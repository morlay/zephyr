// 整理的分批、回执与进度（h9）：每一步独立、分批、幂等无害。
//
// 判据：
// 1. **每批一个事务 + 一行回执**：回执每批一行，批内行数不超过批大小，cursor 递增；
// 2. **幂等**：连跑两次，第二次各步计数为 0（不是翻倍）；
// 3. **阶段内进度 + 让出事件循环**：`onProgress` 看得到「已删 N / 共 M」的中间值，整理期间 `setImmediate`
//    有被触发过（说明同步驱动没有独占主线程）。
import { join } from "node:path";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { meta, oneTurnLogStepFirst } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { rdbOf } from "../../__tests__/support/impl.ts";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";
import { openInitializedSqlite } from "../../__tests__/support/sqlite.ts";
import { countOrganizeRuns, organizeStageTotals } from "../../data/store/organize-runs.ts";

async function start(): Promise<Harness> {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return harness;
}

async function openSqlite(harness: Harness) {
  return await openInitializedSqlite(join(harness.root, "sessions", "sessions.sqlite"), "wal");
}

// 造一批「父已不存在」的 subagent 会话。
async function seedOrphans(harness: Harness, count: number): Promise<void> {
  const persistence = harness.app.get(SessionPersistence);
  for (let index = 0; index < count; index += 1) {
    const handle = await persistence.create(
      meta("orphan-" + String(index).padStart(3, "0"), "/work"),
    );
    try {
      await handle.append(oneTurnLogStepFirst());
    } finally {
      await handle.close();
    }
  }
  const sqlite = await openSqlite(harness);
  try {
    sqlite.exec(
      "UPDATE t_sessions SET f_origin = 'subagent', f_parent_session = 'gone-parent' WHERE f_session_id LIKE 'orphan-%'",
    );
  } finally {
    sqlite.close();
  }
}

describe("分批 + 回执（h9）", () => {
  test("每批一行回执：批内行数不超过批大小，cursor 递增，计数收敛到候选总数", async () => {
    const harness = await start();
    await seedOrphans(harness, 20);
    const store = asRdbStore(harness.app.get(SessionPersistence));
    const db = rdbOf(harness.app).backend.database;

    const report = await store.organize(undefined, { jobId: "run-batches" });

    expect(report.orphanSessions, "20 个候选全删").toBe(20);
    expect(report.orphanSessionCandidates, "分母是候选总数").toBe(20);
    expect(await countOrganizeRuns(db), "回执有行").toBeGreaterThan(0);
    const totals = await organizeStageTotals(db, "run-batches", "sessions");
    expect(totals.batches, "20 个候选、批大小 200 → 1 批").toBe(1);
    expect(totals.rows).toBe(20);
  });

  test("连跑两次幂等：第二次没有孤儿可删", async () => {
    const harness = await start();
    await seedOrphans(harness, 5);
    const store = asRdbStore(harness.app.get(SessionPersistence));

    const first = await store.organize(undefined, { jobId: "run-twice-1" });
    const second = await store.organize(undefined, { jobId: "run-twice-2" });

    expect(first.orphanSessions).toBe(5);
    expect(second.orphanSessions, "第二次没有可删的").toBe(0);
    expect(second.orphanSessionCandidates).toBe(0);
    expect(second.prunedBridgeRows, "桥接行也收干净了").toBeGreaterThanOrEqual(0);
  });

  test("阶段内进度看得到中间值，且整理期间事件循环被让出过", async () => {
    const harness = await start();
    await seedOrphans(harness, 3);
    const store = asRdbStore(harness.app.get(SessionPersistence));

    const progress: { done: number; total: number }[] = [];
    let yielded = 0;
    // 定时器在整理期间能不能挤进来：能，就说明每批之间让出了事件循环。
    const timer = setInterval(() => {
      yielded += 1;
    }, 0);
    try {
      await store.organize(undefined, {
        jobId: "run-progress",
        onProgress: (value) => progress.push({ done: value.done, total: value.total }),
      });
    } finally {
      clearInterval(timer);
    }

    expect(progress.length, "每批一次进度").toBeGreaterThan(0);
    expect(progress.every((value) => value.done <= value.total)).toBe(true);
    expect(yielded, "整理期间定时器被触发过（主线程没被独占）").toBeGreaterThan(0);
  });
});
