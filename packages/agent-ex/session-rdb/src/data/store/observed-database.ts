// 数据库的观察层：**洋葱包裹** `Database`，查询耗时与语句文本都在这一层记。
//
// 为什么是包裹而不是库里的回调钩子：开关归装配——装了日志面就包一层，没装就原样返回；
// 也不需要把「怎么记」写进 zephyr-rdb（它零层内依赖，不认识日志与跨度）。
//
// 语句文本是**插值后**的可执行 SQL（参数已填）：排查时能直接复制去跑。
// 只在 debug / warn / error 级输出——语句里可能带业务数据，生产上把门槛抬到 info 即可关掉内容。
import { render, type Database, type Fragment, type QueryOptions } from "@morlay/zephyr-rdb";
import type { LogAttributes, Logger } from "@morlay/zephyr-log";

/** 慢查询阈值（毫秒）：超过它就从「调试细节」升成「值得看一眼」。 */
const SLOW_QUERY_MS = 50;

/**
 * 一个字符串的 SQL 字面量（单引号翻倍，两种方言都认）。
 * @param text - 原始文本。
 * @returns 带引号的字面量。
 */
function quoteOf(text: string): string {
  return "'" + text.split("'").join("''") + "'";
}

// 一个值的展示上限（字符）：超过就截断并标出省略了多少。
//
// 为什么截值不截语句：慢查询日志的用途是「看清这条语句打到哪」——表名、列名、WHERE 的结构比参数里的
// 正文重要得多。把整句砍到 200 字符时，恰恰是长 INSERT 的列表尾与 WHERE 被砍掉（真机上用户只看到
// `INSERT INTO "t_session_events__fk_free" (…`，看不到要排查的列）。
const MAX_LITERAL_CHARS = 200;

// 一段长文本的截断标记：前 N 字符 + 「…(+N chars)」。
function clippedText(text: string): string {
  if (text.length <= MAX_LITERAL_CHARS) return quoteOf(text);
  const rest = text.length - MAX_LITERAL_CHARS;
  return quoteOf(text.slice(0, MAX_LITERAL_CHARS)) + "…(+" + String(rest) + " chars)";
}

/**
 * 一个参数值的 SQL 字面量（与参考实现 octohelm/storage 的 InterpolateParams 同口径）。
 *
 * 长值截断并标记（见 `MAX_LITERAL_CHARS`）：文本是「前 200 字符 + …(+N chars)」，二进制是
 * 「X…(N bytes)」（引号由 `quoteOf` 加）；语句结构（表、列、WHERE）永远完整。
 * @param value - 参数值。
 * @returns 可执行的 SQL 字面量（长值只用于展示，不能直接跑）。
 */
function literalOf(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value instanceof Date) return quoteOf(value.toISOString());
  if (typeof value === "string") return clippedText(value);
  if (value instanceof Uint8Array)
    return "X" + quoteOf("…(" + String(value.byteLength) + " bytes)");
  return clippedText(JSON.stringify(value) ?? "");
}

/**
 * 把参数插进语句：SQLite 是 `?`（按序），PostgreSQL 是 `$n`（按号）。
 *
 * 占位符与参数个数对不上（方言差异 / 预编译语句）时退回占位符文本——插错了比不插更糟。
 * @param dialect - 方言名。
 * @param text - 渲染后的语句（带占位符）。
 * @param params - 参数。
 * @returns 可直接执行的语句文本。
 */
function sqlTextOf(dialect: string, text: string, params: readonly unknown[]): string {
  if (params.length === 0) return text;
  if (dialect === "sqlite") {
    const parts = text.split("?");
    if (parts.length - 1 !== params.length) return text;
    let out = parts[0] ?? "";
    params.forEach((param, index) => {
      out = out + literalOf(param) + (parts[index + 1] ?? "");
    });
    return out;
  }
  return text.replace(/\$(\d+)/gu, (match, index: string) => {
    const at = Number(index) - 1;
    return at >= 0 && at < params.length ? literalOf(params[at]) : match;
  });
}

/**
 * 语句文本的短形：**只把空白压成一行，不截断**。
 *
 * 截断是慢查询日志最不该做的一件事：它砍掉的通常是列表尾与 WHERE——排查时最需要的部分。
 * 长度由值那一侧控制（`literalOf` 截长值），语句结构一律完整。
 * @param sql - 语句文本。
 * @returns 压成一行、结构完整的语句。
 */
function shortSqlOf(sql: string): string {
  return sql.replace(/\s+/gu, " ").trim();
}

/**
 * SQL 的首个关键字（操作名）。
 * @param sql - 语句文本。
 * @returns 大写的操作名（如 `SELECT`）。
 */
function operationOf(sql: string): string {
  const match = /^\s*([a-z]+)/iu.exec(sql);
  return (match?.[1] ?? "unknown").toUpperCase();
}

/**
 * 方言 → semconv 的 `db.system.name`。
 * @param database - 被包的库。
 * @returns `sqlite` 或 `postgresql`。
 */
function systemOf(database: Database): string {
  return database.dialect.name === "sqlite" ? "sqlite" : "postgresql";
}

/**
 * 用日志面包一层 `Database`：每个读/写/事务调用记一条（失败 ≥ 慢查询 ≥ 正常）。
 *
 * 查询发生在谁的 span 里，这条日志就带谁的 `traceId`——按 traceId 过滤即可拿到「一次操作碰过的库」。
 * @param database - 被包的库。
 * @param logger - 结构化日志面。
 * @returns 同一接口的观察层（没有日志面时调用方直接用它自己那份）。
 */
export function observedDatabase(database: Database, logger: Logger): Database {
  /**
   * 记一条。
   * @param text - 占位符语句。
   * @param params - 参数。
   * @param durationMs - 耗时。
   * @param rows - 读到的行数（写/事务不给）。
   * @param error - 失败对象。
   */
  const emit = (
    text: string,
    params: readonly unknown[],
    durationMs: number,
    rows: number | undefined,
    error: unknown,
  ): void => {
    const level = error !== undefined ? "error" : durationMs >= SLOW_QUERY_MS ? "warn" : "debug";
    if (!logger.enabled(level)) return;
    const sql = sqlTextOf(database.dialect.name, text, params);
    const attributes: LogAttributes = {
      "db.system.name": systemOf(database),
      "db.operation.name": operationOf(text),
      "db.query.text": shortSqlOf(sql),
      // 自定义属性：语句耗时（OTel 的时长属于 span，logs semconv 里没有它）。
      duration_ms: Math.round(durationMs),
      ...(rows === undefined ? {} : { "db.response.returned_rows": rows }),
    };
    if (error !== undefined) {
      logger.error(errorOf(error), attributes);
      return;
    }
    if (level === "warn") logger.warn("db slow query", attributes);
    else logger.debug("db query", attributes);
  };

  /**
   * 包一个返回 Promise 的调用。
   * @param query - 要执行的片段。
   * @param run - 真正的调用。
   * @param rowsOf - 从结果里数行数（读路径给）。
   * @returns 原结果。
   */
  const timed = async <T>(
    query: Fragment,
    run: () => Promise<T>,
    rowsOf?: (value: T) => number,
  ): Promise<T> => {
    const rendered = render(query, database.dialect.name);
    const started = performance.now();
    try {
      const value = await run();
      emit(rendered.text, rendered.params, performance.now() - started, rowsOf?.(value), undefined);
      return value;
    } catch (error) {
      emit(rendered.text, rendered.params, performance.now() - started, undefined, error);
      throw error;
    }
  };

  const observed: Database = {
    ...database,
    read: (query, options) =>
      timed(
        query,
        () => database.read(query, options),
        (rows) => rows.length,
      ),
    write: (query, options) =>
      timed(
        query,
        () => database.write(query, options),
        (rows) => rows.length,
      ),
    run: (query, options) => timed(query, () => database.run(query, options)),
    iterate: <T>(query: Fragment, options?: QueryOptions): AsyncIterable<T> => {
      const rendered = render(query, database.dialect.name);
      const started = performance.now();
      return (async function* (): AsyncGenerator<T> {
        let rows = 0;
        try {
          for await (const row of database.iterate<T>(query, options)) {
            rows += 1;
            yield row;
          }
        } catch (error) {
          emit(rendered.text, rendered.params, performance.now() - started, undefined, error);
          throw error;
        }
        emit(rendered.text, rendered.params, performance.now() - started, rows, undefined);
      })();
    },
    transaction: async (fn, options) => {
      const started = performance.now();
      try {
        // 洋葱要包到回调里：rdbkit 交给 fn 的是**事务内的原始库**，不再包一层的话，
        // 事务里的所有语句都会绕过观察层（只有事务边界有日志）。
        const value = await database.transaction(
          (scoped) => fn(observedDatabase(scoped, logger)),
          options,
        );
        if (logger.enabled("debug")) {
          logger.debug("db transaction", {
            "db.system.name": systemOf(database),
            "db.transaction.outcome": "commit",
            duration_ms: Math.round(performance.now() - started),
          });
        }
        return value;
      } catch (error) {
        // 事务层记的是「整段回滚」：失败语句本身已有一条带 SQL 的 error，这条补上库与总耗时。
        if (logger.enabled("error")) {
          logger.error(errorOf(error), {
            "db.system.name": systemOf(database),
            "db.transaction.outcome": "rollback",
            duration_ms: Math.round(performance.now() - started),
          });
        }
        throw error;
      }
    },
  };
  return observed;
}

/**
 * 观测里的错误收成 `Error`（非 Error 的抛出物按 JSON 取一段文本，别落成 \"[object Object]\"）。
 * @param error - 抛出物。
 * @returns 一个 `Error`。
 */
function errorOf(error: unknown): Error {
  if (error instanceof Error) return error;
  if (typeof error === "string") return new Error(error);
  try {
    return new Error(JSON.stringify(error));
  } catch {
    // 循环引用之类：JSON 也会抛，退回类型名。
    return new Error(typeof error);
  }
}
