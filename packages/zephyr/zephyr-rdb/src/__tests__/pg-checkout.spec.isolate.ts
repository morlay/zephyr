import { EventEmitter } from "node:events";
import { onTestFinished, vi } from "vitest";
import { expect, test } from "@morlay/zephyr/testing";
import { fragment, openDatabase } from "@morlay/zephyr-rdb";

// 只替换 pg 的池；保留 Node 真正的 error 事件语义。模块替换在独立 worker 内生效。
vi.mock("pg", () => ({
  Pool: class extends EventEmitter {
    connect = connect;
    async end(): Promise<void> {}
  },
}));

class Client extends EventEmitter {
  query = vi.fn<(text: string) => unknown>().mockResolvedValue({ rows: [] });
  release = vi.fn<(reason?: Error) => void>();
}

const connect = vi.fn<(ready: (error: undefined, client: Client) => void) => void>();
async function setup() {
  const client = new Client();
  connect.mockReset().mockImplementation((ready) => ready(undefined, client));
  const db = await openDatabase({
    dialect: "postgres",
    connectionString: "postgres://localhost/test",
  });
  onTestFinished(() => db.close());
  return { client, db, lost: new Error("connection terminated") };
}

test("正常回滚后可复用；多次借还不会累积监听，也不删除别人的监听", async () => {
  const { client, db } = await setup();
  const other = vi.fn();
  client.on("error", other);
  const business = new Error("stop");
  for (let i = 0; i < 12; i += 1) {
    await expect(
      db.transaction(async () => {
        throw business;
      }),
    ).rejects.toBe(business);
    expect(client.listeners("error")).toEqual([other]);
    expect(client.release).toHaveBeenLastCalledWith(undefined);
  }
  expect(client.release).toHaveBeenCalledTimes(12);
  expect(client.query).toHaveBeenLastCalledWith("ROLLBACK");
});

test("事务中连续断连保留首错，只丢弃一次；后续操作借新连接，不重跑回调", async () => {
  const { client, db, lost } = await setup();
  const work = vi.fn(async () => {
    client.emit("error", lost);
    client.emit("error", new Error("socket closed"));
    expect(client.release).not.toHaveBeenCalled();
  });
  await expect(db.transaction(work)).rejects.toBe(lost);
  expect(work).toHaveBeenCalledTimes(1);
  expect(client.query).not.toHaveBeenCalledWith("COMMIT");
  expect(client.release).toHaveBeenCalledExactlyOnceWith(lost);
  expect(client.listenerCount("error")).toBe(0);
  const replacement = new Client();
  connect.mockImplementation((ready) => ready(undefined, replacement));
  await db.run(fragment("SELECT 1"));
  expect(replacement.release).toHaveBeenCalledTimes(1);
});

test("提交和回滚都失败时，返回提交错误而非回滚错误，不重放写入", async () => {
  const { client, db } = await setup();
  const commit = new Error("connection terminated during commit");
  const rollback = new Error("not queryable");
  client.query.mockImplementation(async (text) => {
    if (text === "COMMIT") throw commit;
    if (text === "ROLLBACK") throw rollback;
    return { rows: [] };
  });
  await expect(db.transaction((tx) => tx.run(fragment("SELECT 1")))).rejects.toBe(commit);
  expect(client.query.mock.calls.map(([text]) => text)).toEqual([
    "BEGIN",
    "SELECT 1",
    "COMMIT",
    "ROLLBACK",
  ]);
  expect(client.release).toHaveBeenCalledExactlyOnceWith(rollback);
});

test("游标关闭等待期间断连仍能归还，不再等待 ReadyForQuery", async () => {
  const { client, db, lost } = await setup();
  client.query.mockReturnValue({
    read: async () => [{ n: 1 }],
    close: () => {
      client.emit("error", lost);
      return new Promise<void>(() => undefined);
    },
  });
  for await (const row of db.iterate(fragment("SELECT 1 AS n"))) {
    expect(row).toEqual({ n: 1 });
    break;
  }
  expect(client.release).toHaveBeenCalledExactlyOnceWith(lost);
  expect(client.listenerCount("error")).toBe(0);
});

test("交接连接的同一轮就断开，不开始事务", async () => {
  const { client, db, lost } = await setup();
  connect.mockImplementation((ready) => {
    ready(undefined, client);
    client.emit("error", lost);
  });
  await expect(db.transaction(async () => 1)).rejects.toBe(lost);
  expect(client.query).not.toHaveBeenCalled();
  expect(client.release).toHaveBeenCalledExactlyOnceWith(lost);
});

test("游标最后一批未收到 ReadyForQuery 就断开，读操作能失败并释放", async () => {
  const { client, db, lost } = await setup();
  client.query.mockReturnValue({
    read: () => {
      client.emit("error", lost);
      return new Promise<never>(() => undefined);
    },
  });
  await expect(db.read(fragment("SELECT 1"))).rejects.toMatchObject({
    kind: "connection",
    cause: lost,
  });
  expect(client.release).toHaveBeenCalledExactlyOnceWith(lost);
  expect(client.listenerCount("error")).toBe(0);
});

test("BEGIN 和 COMMIT 的响应后紧跟断连：不启动回调，也不撤销已经确认的提交", async () => {
  for (const phase of ["BEGIN", "COMMIT"]) {
    const { client, db, lost } = await setup();
    const work = vi.fn(async () => 42);
    client.query.mockImplementation(async (text) => {
      if (text === phase) client.emit("error", lost);
      return { rows: [] };
    });
    const result = db.transaction(work);
    if (phase === "BEGIN") {
      await expect(result).rejects.toBe(lost);
      expect(work).not.toHaveBeenCalled();
    } else {
      await expect(result).resolves.toBe(42);
      expect(work).toHaveBeenCalledTimes(1);
    }
    expect(client.release).toHaveBeenCalledExactlyOnceWith(lost);
  }
});

test("库关闭唤醒在飞的游标读，只关闭一次并在归还连接前撤销监听", async () => {
  const { client, db } = await setup();
  const started = Promise.withResolvers<void>();
  const close = vi.fn(async () => undefined);
  client.query.mockReturnValue({
    read: () => {
      started.resolve();
      return new Promise<never>(() => undefined);
    },
    close,
  });
  client.release.mockImplementation(() => {
    expect(client.listenerCount("error")).toBe(0);
  });
  const result = expect(db.read(fragment("SELECT 1"))).rejects.toMatchObject({ kind: "closed" });
  await started.promise;
  await db.close();
  await result;
  expect(close).toHaveBeenCalledTimes(1);
  expect(client.release).toHaveBeenCalledTimes(1);
});
