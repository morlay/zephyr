// 慢查询日志的两条口径：**语句不截断**（表名 / 列名 / WHERE 完整），**长值截断并标记**。
//
// 真机上的形态：一条 10 KB JSON 的 INSERT，日志里只剩 `INSERT INTO "t_session_events__fk_free" (…`——
// 要排查的列恰好被砍掉。所以截断只落在值上，语句结构一律完整。
import { fragment } from "@morlay/zephyr-rdb";
import { isLogger, type Logger } from "@morlay/zephyr-log";
import { openRdbBackend } from "@morlay/session-rdb";
import { describe, expect, test } from "vitest";
import { observedDatabase } from "../store/observed-database.ts";

interface Logged {
  readonly level: string;
  readonly message: string;
  readonly attributes: Readonly<Record<string, unknown>>;
}

// 日志里的语句文本（只可能是字符串）：不是字符串就当空，避免把对象 String() 成 "[object Object]"。
function sqlOf(entry: Logged | undefined): string {
  const text = entry?.attributes["db.query.text"];
  return typeof text === "string" ? text : "";
}

function collector(): { logger: Logger; logged: Logged[] } {
  const logged: Logged[] = [];
  const record =
    (level: string) =>
    (message: unknown, attributes?: unknown): void => {
      logged.push({
        level,
        message: String(message),
        attributes: typeof attributes === "object" && attributes !== null ? { ...attributes } : {},
      });
    };
  // 结构性替身（观察层只用到 enabled 与四个级别方法 + withName 派生）：
  // 用运行期判据收窄，而不是把断言写成 Logger。
  const stub: unknown = {
    debug: record("debug"),
    info: record("info"),
    warn: record("warn"),
    error: record("error"),
    enabled: () => true,
    withName: () => stub,
  };
  if (!isLogger(stub)) throw new Error("[observed-database test] 日志替身不像 Logger");
  return { logged, logger: stub };
}

describe("慢查询日志", () => {
  test("10 KB JSON 参数：语句完整（表名 / 列名 / WHERE 都在），值被标记省略", async () => {
    const backend = await openRdbBackend({ type: "sqlite", path: ":memory:" });
    const { logger, logged } = collector();
    const database = observedDatabase(backend.database, logger);
    try {
      await database.run(
        fragment(
          'CREATE TABLE "t_probe_events" ("f_session_id" text, "f_data" text, "f_kind" text)',
        ),
      );
      logged.length = 0;

      const bigJson = JSON.stringify({ payload: "x".repeat(10 * 1024) });
      await database.run(
        fragment(
          'INSERT INTO "t_probe_events" ("f_session_id", "f_data", "f_kind") VALUES (?, ?, ?)',
          ["s1", bigJson, "json"],
        ),
      );

      const entry = logged.find((item) => item.message === "db query");
      expect(entry, "没有记日志").toBeDefined();
      const sql = sqlOf(entry);

      // ① 语句结构完整：表名、完整列清单、VALUES 的闭合括号都在。
      expect(sql).toContain(
        'INSERT INTO "t_probe_events" ("f_session_id", "f_data", "f_kind") VALUES (',
      );
      expect(sql.endsWith(")"), "语句没有被砍断").toBe(true);
      expect(sql.length).toBeGreaterThan(200);
      // ② 长值被截断并标记（前 200 字符 + 省略数）。
      expect(sql).toMatch(/…\(\+\d+ chars\)/u);
      expect(sql, "没有把 10 KB 原样写进日志").not.toContain("x".repeat(300));
      // ③ 短值原样。
      expect(sql).toContain("'s1'");
      expect(sql).toContain("'json'");
    } finally {
      await backend.close();
    }
  });

  test("二进制参数只报字节数（不把 hex 全写进日志）", async () => {
    const backend = await openRdbBackend({ type: "sqlite", path: ":memory:" });
    const { logger, logged } = collector();
    const database = observedDatabase(backend.database, logger);
    try {
      await database.run(fragment('CREATE TABLE "t_probe_blob" ("f_data" blob)'));
      logged.length = 0;
      await database.run(
        fragment('INSERT INTO "t_probe_blob" ("f_data") VALUES (?)', [new Uint8Array(4096)]),
      );
      const sql = sqlOf(logged.find((item) => item.message === "db query"));
      expect(sql).toContain("bytes)");
      expect(sql.length, "hex 没有全写进日志").toBeLessThan(300);
    } finally {
      await backend.close();
    }
  });
});
