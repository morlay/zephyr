import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, types as pgTypes, type PoolClient } from "pg";
/** pg 的 OID 枚举（`pg-types` 的 `TypeId`：从 `pg` 的 `types` 面取，不另引包）。 */
type TypeId = Parameters<typeof pgTypes.getTypeParser>[0];
import Cursor from "pg-cursor";
import { canceledError } from "../error.ts";
import { isRecord } from "../record.ts";
import { closedError, createLifecycle } from "./lifecycle.ts";
import { postgresLibraryKey } from "./library.ts";
import { savepointName, serialQueueFor } from "./queue.ts";
import type { Executor, ExecutorOptions, OpenConfig } from "./types.ts";

// PostgreSQL 的 `bigint`（int8）与 `numeric` 默认由驱动给字符串。
//
// 值是 64 位整数时**不能用 Number 兜**（超过 `2^53` 就悄悄丢精度，`uint64` 的 ID 会撞车），所以：
// - `int8`（OID 20）→ JS `BigInt`（精确，对应 Go 的 int64 / uint64）；
// - `numeric`（OID 1700）保持驱动默认的字符串（可能是定点小数，BigInt 也不对）。
//
// 业务侧要 number 时自己 `Number(x)`（毫秒时间戳与计数在安全整数内，转换是安全的）。
/**
 * 判据：值是正整数（PG 的 OID 域）。
 * @param value - 任意值。
 * @returns 能不能当 `TypeId` 用。
 */
function isTypeId(value: unknown): value is TypeId {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * 取 pg 的 `TypeId`（我们的端口把 OID 声明成 `number`，`pg-types` 收的是它自己那份枚举）。
 * @param oid - 端口给的 OID。
 * @returns 同一个 OID（按 `TypeId` 看）。
 * @throws 它不是正整数。
 */
function typeIdOf(oid: number): TypeId {
  if (!isTypeId(oid)) throw new TypeError(`[zephyr-rdb] 不是合法 OID：${String(oid)}`);
  return oid;
}

export function bigintTypes(): {
  getTypeParser: (oid: number, format?: "text" | "binary") => (value: string) => unknown;
} {
  const INT8 = 20;
  return {
    getTypeParser(oid, format) {
      if (oid === INT8) {
        return (value: string) => (value === null ? null : BigInt(value));
      }
      return pgTypes.getTypeParser(typeIdOf(oid), format);
    },
  };
}

interface QueryResultRows {
  readonly rows: unknown[];
}

// `pg_backend_pid()` 回来的那一列：整数就是整数（驱动按 int4 给 number），别的形状一律 fail loud。
function readPid(row: unknown): number {
  if (!isRecord(row)) throw new Error("zephyr-rdb: pg_backend_pid() 没回行");
  const pid = row["pid"];
  if (typeof pid !== "number") {
    throw new Error(`zephyr-rdb: pg_backend_pid() 回了 ${typeof pid}，不是整数`);
  }
  return pid;
}

// pg-pool 只监听空闲连接；借出期间同一次断连可能连续发出多个 error。
// 只标记，不在事件里归还：在飞的查询、事务回调或游标仍持有这条连接。
function trackClient(client: PoolClient) {
  let failure: Error | undefined;
  let released = false;
  const onError = (error: Error): void => {
    failure ??= error;
  };
  client.on("error", onError);
  return {
    client,
    check(): void {
      if (failure !== undefined) throw failure;
    },
    async rollback(...statements: string[]): Promise<void> {
      if (failure !== undefined) return;
      try {
        for (const statement of statements) await client.query(statement);
      } catch (error) {
        // 回滚本身失败时，保留引发回滚的原错；这条连接也不能再提交或复用。
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    },
    release: (): void => {
      if (released) return;
      released = true;
      client.off("error", onError);
      client.release(failure);
    },
  };
}

type Lease = ReturnType<typeof trackClient>;

// pg-pool 已经移除了空闲监听。在回调内同步接手，不能等 await 恢复后才监听。
function checkout(pool: Pool): Promise<Lease> {
  return new Promise((resolve, reject) => {
    pool.connect((error, client) => {
      if (error || client === undefined) {
        reject(error ?? new Error("pg-pool: missing client"));
        return;
      }
      resolve(trackClient(client));
    });
  });
}

// PostgreSQL 连接池：返回池上的执行面（游标 + int8 → BigInt）。
export function openPostgres(config: Extract<OpenConfig, { dialect: "postgres" }>): Executor {
  const pool = new Pool({ connectionString: config.connectionString, types: bigintTypes() });
  // 空闲连接出错时 pg-pool 已经把它移出池；后续借用不受影响。
  pool.on("error", () => undefined);
  // 写队列按库身份共享：同进程里指向同一个库（连接串 + schema）的实例共用一条队列。
  const enqueue = serialQueueFor(postgresLibraryKey(config.connectionString, config.schema));
  // 当前异步上下文所在的事务连接（嵌套时共享同一条连接，用保存点）。
  const current = new AsyncLocalStorage<Lease>();
  const lifecycle = createLifecycle();
  // backend pid 每连接查一次：取消要按 pid 让服务端停下这条语句。
  const backendPids = new WeakMap<PoolClient, number>();

  const pidOf = async (client: PoolClient): Promise<number> => {
    const known = backendPids.get(client);
    if (known !== undefined) return known;
    const result = await client.query("SELECT pg_backend_pid() AS pid");
    const pid = readPid(result.rows[0]);
    backendPids.set(client, pid);
    return pid;
  };

  // 取消：`AbortSignal` 触发时从池里另取连接发 `pg_cancel_backend`（真取消，不是只在前后检查）。
  // 注册返回解绑函数；没有信号时是空操作，不额外往返。
  const armCancel = async (
    client: PoolClient,
    signal: AbortSignal | undefined,
  ): Promise<() => void> => {
    if (signal === undefined) return () => undefined;
    await pidOf(client);
    const onAbort = (): void => {
      void (async () => {
        try {
          const pid = backendPids.get(client);
          if (pid !== undefined) await pool.query("SELECT pg_cancel_backend($1)", [pid]);
        } catch {
          // 取消是尽力而为：语句前后的检查已经足够让调用方拿到 `canceled`。
        }
      })();
    };
    signal.addEventListener("abort", onAbort, { once: true });
    return () => signal.removeEventListener("abort", onAbort);
  };

  // 一条语句：注册取消 → 执行 → 解绑。
  const execute = async (
    lease: Lease,
    text: string,
    params: readonly unknown[],
    options: ExecutorOptions | undefined,
  ): Promise<QueryResultRows> => {
    lease.check();
    const { client } = lease;
    const detach = await armCancel(client, options?.signal);
    try {
      lease.check();
      // 驱动收的是可变数组：这里展开一份，别把调用方的只读视图交出去。
      const result = await client.query(text, [...params]);
      return { rows: result.rows };
    } finally {
      detach();
    }
  };

  // 真游标：按 200 行一批从连接读，调用方提前 break 时释放。
  // `onRelease` 只在池路径上传（事务连接由事务自己归还）；登记进生命周期，`close()` 时先关游标。
  const cursorRows = async function* (
    lease: Lease,
    text: string,
    params: readonly unknown[],
    signal: AbortSignal | undefined,
    onRelease?: () => void,
  ): AsyncIterable<unknown> {
    // 先取 backend pid（`armCancel`）：游标一旦提交，这条连接上的查询要等游标读完才轮到，
    // pid 查询排在游标后面就永远等不到。
    lease.check();
    const { client } = lease;
    const detach = await armCancel(client, signal);
    let cursor: Cursor;
    try {
      lease.check();
      lifecycle.assertOpen("iterate");
      cursor = client.query(new Cursor(text, [...params]));
    } catch (error) {
      detach();
      throw error;
    }
    // 断连后不会再有 ReadyForQuery，最后一批 read 或 close 可能一直等。
    // 一个游标同时只等一步；关闭时先唤醒在飞的读，归还连接前撤掉监听。
    let interrupt: ((error: Error) => void) | undefined;
    const onError = (error: Error): void => interrupt?.(error);
    client.on("error", onError);
    const waitForCursor = <T>(operation: () => Promise<T>): Promise<T> =>
      new Promise((resolve, reject) => {
        lease.check();
        interrupt = reject;
        void operation().then(resolve, reject);
      });
    let closing: Promise<void> | undefined;
    const close = (): Promise<void> => {
      if (closing !== undefined) return closing;
      if (lifecycle.closed) interrupt?.(closedError("iterate"));
      detach();
      closing = waitForCursor(() => cursor.close())
        .catch(() => undefined)
        .finally(() => client.off("error", onError));
      return closing;
    };
    const unregister = lifecycle.register({
      close,
      release: () => onRelease?.(),
    });
    try {
      for (;;) {
        // 批次之间检查取消：单条语句已被 `pg_cancel_backend` 打断，这里管「不再要下一批」。
        if (signal?.aborted === true) throw canceledError(signal.reason);
        let rows: readonly unknown[];
        try {
          lifecycle.assertOpen("iterate");
          rows = await waitForCursor(() => cursor.read(200));
        } catch (error) {
          // close() 关掉游标后 read 会拒绝：调用方拿到「库已关闭」，不是驱动裸错。
          if (lifecycle.closed) throw closedError("iterate");
          throw error;
        }
        if (rows.length === 0) return;
        for (const row of rows) yield row;
      }
    } finally {
      unregister();
      await close();
    }
  };

  const pooledIterate = async function* (
    text: string,
    params: readonly unknown[],
    signal: AbortSignal | undefined,
  ): AsyncIterable<unknown> {
    lifecycle.assertOpen("iterate");
    const lease = await checkout(pool);
    try {
      lifecycle.assertOpen("iterate");
      yield* cursorRows(lease, text, params, signal, lease.release);
    } finally {
      lease.release();
    }
  };

  // 一条连接上的执行面（顶层事务与嵌套事务共用）。
  const scopeOf = (lease: Lease): Executor => ({
    iterate: (text, params, options) => cursorRows(lease, text, params, options?.signal),
    async write(text, params, options) {
      lifecycle.assertOpen("write");
      const result = await execute(lease, text, params, options);
      return result.rows;
    },
    async run(text, params, options) {
      lifecycle.assertOpen("run");
      await execute(lease, text, params, options);
    },
    transaction(fn) {
      const name = savepointName();
      return (async () => {
        lease.check();
        const { client } = lease;
        await client.query(`SAVEPOINT ${name}`);
        try {
          lease.check();
          const result = await current.run(lease, () => fn(scopeOf(lease)));
          lease.check();
          await client.query(`RELEASE SAVEPOINT ${name}`);
          return result;
        } catch (error) {
          await lease.rollback(`ROLLBACK TO SAVEPOINT ${name}`, `RELEASE SAVEPOINT ${name}`);
          throw error;
        }
      })();
    },
    async close() {
      // 连接由顶层事务释放，这里什么都不做。
    },
  });

  const executor: Executor = {
    // 事务内的读必须走事务连接：池里另取一条连接读不到本事务未提交的写入，
    // 症状是「事务里刚 update 完再 select 回来还是旧值」（写路径用它做位点校验时就是误报）。
    iterate(text, params, options) {
      lifecycle.assertOpen("iterate");
      const lease = current.getStore();
      return lease === undefined
        ? pooledIterate(text, params, options?.signal)
        : cursorRows(lease, text, params, options?.signal);
    },
    // 写通道与 `run` 共用队列：事务外带 `RETURNING` 的写不会和别的事务交错。
    write(text, params, options) {
      lifecycle.assertOpen("write");
      const lease = current.getStore();
      if (lease !== undefined) return scopeOf(lease).write(text, params, options);
      return enqueue(async () => {
        lifecycle.assertOpen("write");
        const held = await checkout(pool);
        try {
          return (await execute(held, text, params, options)).rows;
        } finally {
          held.release();
        }
      });
    },
    run(text, params, options) {
      lifecycle.assertOpen("run");
      const lease = current.getStore();
      if (lease !== undefined) return scopeOf(lease).run(text, params, options);
      return enqueue(async () => {
        lifecycle.assertOpen("run");
        const held = await checkout(pool);
        try {
          await execute(held, text, params, options);
        } finally {
          held.release();
        }
      });
    },
    transaction(fn) {
      lifecycle.assertOpen("transaction");
      const held = current.getStore();
      if (held !== undefined) return scopeOf(held).transaction(fn);
      return enqueue(async () => {
        lifecycle.assertOpen("transaction");
        const lease = await checkout(pool);
        const { client } = lease;
        try {
          lease.check();
          await client.query(
            config.isolationLevel === undefined
              ? "BEGIN"
              : `BEGIN ISOLATION LEVEL ${config.isolationLevel.toUpperCase()}`,
          );
          lease.check();
          const result = await current.run(lease, () => fn(scopeOf(lease)));
          lease.check();
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await lease.rollback("ROLLBACK");
          throw error;
        } finally {
          lease.release();
        }
      });
    },
    async close() {
      // 幂等：第二次直接返回。
      if (lifecycle.closed) return;
      lifecycle.beginClose();
      // 先关在飞游标并交还它们的连接：`pool.end()` 会等所有 client 归还，不先关就永久 pending。
      await lifecycle.interruptAll();
      await enqueue(async () => undefined);
      await pool.end();
    },
  };
  return executor;
}
