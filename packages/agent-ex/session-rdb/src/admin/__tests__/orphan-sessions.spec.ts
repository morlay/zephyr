// 孤儿 subagent 会话的回收口径：**不看归档、也不看写句柄**。
//
// 为什么句柄不算：整理停写靠维护门（进门已拒绝 pending、门挡住之后到达的写），闲置句柄既不构成并发写、
// 也不该保护任何一行。孤儿 subagent 会话尤其没有「用户切回来」这回事——父已经不存在、它自己也不在列表里，
// 按句柄跳过它，用户看到的就是「整理没清干净」（真机症状）。
import { SessionId } from "@morlay/dsh-session/contract";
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
        " WHERE f_session_id = '" + id + "'",
    );
  } finally {
    sqlite.close();
  }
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
    const writer = await harness.app.get(SessionPersistence).open(SessionId("orphan-live"), "write");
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
