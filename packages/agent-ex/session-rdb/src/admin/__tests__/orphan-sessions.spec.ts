// 孤儿 subagent 会话的回收口径：**不看归档、也不看写句柄**。
//
// 为什么句柄不算：整理停写靠维护门（进门已拒绝 pending、门挡住之后到达的写），闲置句柄既不构成并发写、
// 也不该保护任何一行。孤儿 subagent 会话尤其没有「用户切回来」这回事——父已经不存在、它自己也不在列表里，
// 按句柄跳过它，用户看到的就是「整理没清干净」（真机症状）。
import { SessionId, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { meta, oneTurnLogStepFirst } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";
import { numberOf, openInitializedSqlite } from "../../__tests__/support/sqlite.ts";

async function start(): Promise<Harness> {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return harness;
}

async function openSqlite(harness: Harness) {
  const path = join(harness.root, "sessions", "sessions.sqlite");
  return await openInitializedSqlite(path, "wal");
}

// 造一个「父会话已不存在」的 subagent 会话：判据与 `listOrphanSubagentSessions` 一致。
async function seedOrphan(harness: Harness, id: string, archived = false): Promise<void> {
  const handle = await harness.app.get(SessionPersistence).create(meta(id, "/work"));
  await handle.append(oneTurnLogStepFirst());
  await handle.close();
  const sqlite = await openSqlite(harness);
  try {
    sqlite.exec(
      "UPDATE t_sessions SET f_origin = 'subagent', f_parent_session = 'missing-parent'" +
        (archived ? ", f_archived_at = 1" : "") +
        " WHERE f_session_id = '" +
        id +
        "'",
    );
  } finally {
    sqlite.close();
  }
}

// 造一个 subagent 会话，`f_parent_session` 与归档状态都由用例给（`""` 表示「没有父」）。
async function seedSubagent(
  harness: Harness,
  id: string,
  parent: string | null,
  archived = false,
): Promise<void> {
  const handle = await harness.app.get(SessionPersistence).create(meta(id, "/work"));
  await handle.append(oneTurnLogStepFirst());
  await handle.close();
  const sqlite = await openSqlite(harness);
  try {
    sqlite.exec(
      "UPDATE t_sessions SET f_origin = 'subagent', f_parent_session = " +
        "'" +
        (parent ?? "") +
        "'" +
        (archived ? ", f_archived_at = 1" : "") +
        " WHERE f_session_id = '" +
        id +
        "'",
    );
  } finally {
    sqlite.close();
  }
}

// 造一个普通（主）会话：只用来当父。
async function seedMain(harness: Harness, id: string): Promise<void> {
  const handle = await harness.app.get(SessionPersistence).create(meta(id, "/work"));
  await handle.append(oneTurnLogStepFirst());
  await handle.close();
}

function sessionRows(harness: Harness, id: string): Promise<number> {
  return (async () => {
    const sqlite = await openSqlite(harness);
    try {
      return numberOf(
        sqlite.prepare("SELECT COUNT(*) AS n FROM t_sessions WHERE f_session_id = ?").get(id),
        "n",
      );
    } finally {
      sqlite.close();
    }
  })();
}

describe("孤儿 subagent 会话的回收", () => {
  test("写句柄还开着也删（之前点开过）：整理一次就清掉", async () => {
    const harness = await start();
    await seedOrphan(harness, "orphan-live");
    // 「之前点开过」：写句柄开着、没有未落库的事件（pending 为空）。
    const writer = await harness.app
      .get(SessionPersistence)
      .open(SessionId("orphan-live"), "write");
    expect(await sessionRows(harness, "orphan-live")).toBe(1);

    const report = await asRdbStore(harness.app.get(SessionPersistence)).organize();

    expect(report.orphanSessions, "孤儿会话被回收").toBeGreaterThanOrEqual(1);
    expect(await sessionRows(harness, "orphan-live"), "会话行没了").toBe(0);
    await writer.close();
  });

  test("归档状态不影响：已归档的孤儿同样被删（判据不看归档）", async () => {
    const harness = await start();
    await seedOrphan(harness, "orphan-archived", true);

    const report = await asRdbStore(harness.app.get(SessionPersistence)).organize();

    expect(report.orphanSessions).toBeGreaterThanOrEqual(1);
    expect(await sessionRows(harness, "orphan-archived")).toBe(0);
  });
});
describe("父判定：NULL 不算孤儿、id 跨形态要归一化", () => {
  test("没有父（`f_parent_session` 为空串）：跳过，不删；报告里有 skippedUnknownParent", async () => {
    const harness = await start();
    await seedSubagent(harness, "subagent-without-parent", "");

    const report = await asRdbStore(harness.app.get(SessionPersistence)).organize();

    expect(await sessionRows(harness, "subagent-without-parent"), "没有父不删").toBe(1);
    expect(report.skippedUnknownParent, "跳过数进报告").toBeGreaterThanOrEqual(1);
  });

  test("父 id 与子的 f_parent_session 完全是同一个值时：判成有父，不删", async () => {
    const harness = await start();
    // 写入侧保证 `f_parent_session` 存的是**能 join 的 id**，所以判据直接用原值比（读取侧不再归一化）。
    await seedMain(harness, "session-parent-exact");
    await seedSubagent(harness, "subagent-parent-exact", "session-parent-exact");

    const report = await asRdbStore(harness.app.get(SessionPersistence)).organize();

    expect(await sessionRows(harness, "subagent-parent-exact"), "有父就不删").toBe(1);
    expect(report.orphanSessions).toBe(0);
  });

  test("父确实不在库里：照删（自动清理不能因为求稳而失效）", async () => {
    const harness = await start();
    await seedSubagent(harness, "subagent-real-orphan", "session-gone-parent");

    const report = await asRdbStore(harness.app.get(SessionPersistence)).organize();

    expect(await sessionRows(harness, "subagent-real-orphan")).toBe(0);
    expect(report.orphanSubagentSessions).toBeGreaterThanOrEqual(1);
  });
});

describe("级联：父在同一次整理里被删，子同批走", () => {
  test("父的**会话行**删了、桥接行还在：B 与 C 都保留（前缀还读得出来，不是孤儿）", async () => {
    const harness = await start();
    await seedMain(harness, "keep-a");
    await seedSubagent(harness, "keep-b", "keep-a");
    await seedSubagent(harness, "keep-c", "keep-b");
    const store = asRdbStore(harness.app.get(SessionPersistence));

    // 删除只删会话行（v4 语义）：A 的桥接行一条不删，B 的前缀仍然读得出来。
    const sqlite = await openSqlite(harness);
    try {
      sqlite.exec("DELETE FROM t_sessions WHERE f_session_id = 'keep-a'");
    } finally {
      sqlite.close();
    }

    await store.organize();

    // 真机上就是这一条：92 个「父会话行缺失」的 subagent 里 59 个的父桥接行完好，删它们才是误清理。
    expect(await sessionRows(harness, "keep-b"), "父的桥接行还在：不能删").toBe(1);
    expect(await sessionRows(harness, "keep-c")).toBe(1);
  });

  test("父的**桥接行**也没了：B 与 C 一次整理同批删掉", async () => {
    const harness = await start();
    await seedMain(harness, "cascade-a");
    await seedSubagent(harness, "cascade-b", "cascade-a");
    await seedSubagent(harness, "cascade-c", "cascade-b");
    const store = asRdbStore(harness.app.get(SessionPersistence));

    // 父的会话行与桥接行一起没了 = 前缀真的读不出来了，这才是孤儿。
    const sqlite = await openSqlite(harness);
    try {
      sqlite.exec("DELETE FROM t_session_events WHERE f_session_id = 'cascade-a'");
      sqlite.exec("DELETE FROM t_sessions WHERE f_session_id = 'cascade-a'");
    } finally {
      sqlite.close();
    }

    const report = await store.organize();

    // 一次整理：两层都走（不是只删 B、下一轮再删 C）。
    expect(await sessionRows(harness, "cascade-b")).toBe(0);
    expect(await sessionRows(harness, "cascade-c"), "孙会话同批删掉").toBe(0);
    expect(report.orphanSessions).toBeGreaterThanOrEqual(2);
  });
});
describe("未归档的空会话可以删（前端「切走时清掉空会话」的服务端兜底）", () => {
  test("未归档 + 一条 turn/start 都没有 → 删得掉", async () => {
    const harness = await start();
    // 空会话：只有 config 事件，没有回合（真机上「新建之后什么都没做」的那种）。
    const handle = await harness.app.get(SessionPersistence).create(meta("empty-session", "/work"));
    try {
      await handle.append([
        {
          type: "permission/preset",
          seq: SessionSeq(0),
          time: 1,
          data: { preset: "workspace-write" },
        } satisfies SessionEvent,
      ]);
    } finally {
      await handle.close();
    }

    await asRdbStore(harness.app.get(SessionPersistence)).deleteSession("empty-session");

    expect(await sessionRows(harness, "empty-session"), "会话行没了").toBe(0);
  });

  test("未归档但**有回合** → 仍然 SESSION_NOT_ARCHIVED（错误码不变）", async () => {
    const harness = await start();
    await seedMain(harness, "has-turns");

    await expect(
      asRdbStore(harness.app.get(SessionPersistence)).deleteSession("has-turns"),
    ).rejects.toMatchObject({ code: "SESSION_NOT_ARCHIVED" });
    expect(await sessionRows(harness, "has-turns")).toBe(1);
  });
});
