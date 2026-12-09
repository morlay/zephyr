// 物化与收桥接行（o8 的整理侧）：删除只删会话行，前缀的归属由整理收敛。
//
// 判据见 `.agents/designs/20261209-会话日志、派生与继承.md` 的「删除：只删会话行，关联表留给整理」：
// 整理先物化（父前缀补成子会话自己的桥接行）、再收掉「没有会话行也没有继承行引用」的桥接行，
// 之后才是事件行孤儿回收与统计重建。
import { count, E } from "@morlay/zephyr-rdb";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "vitest";
import { sessionEvents, sessions } from "../entities/index.ts";
import { logSegmentsOf, materializePrefix, readInheritance } from "../store/inheritance.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

// fork 的 fork：B 自己只有 M 之后那几条桥接行（它的前缀在 A 名下），
// 物化 C 时必须按**B 的日志视图**取行——按 B 自己的行取会只抄到尾巴，前缀全丢（真机 24de977f 的 bug）。
async function forkOfFork(mounted: MountedRow): Promise<void> {
  await seedParent(mounted, "a");
  // B = A 的 fork（前缀 A 的 0..11，自己从 seq 12 的继承标记开始），再长一回合（seq 13..18）。
  await forkChild(mounted, "a", "b", 12);
  const handle = await mounted.persistence.open(SessionId("b"), "write");
  try {
    await handle.append(turnLog(13, 2));
  } finally {
    await handle.close();
  }
  // C = B 的 fork（前缀 B 的 0..18，共 19 条），自己从 seq 19 开始。
  await forkChild(mounted, "b", "c", 19);
}

function twoTurns(): SessionEvent[] {
  return [...turnLog(0, 1), ...turnLog(6, 2)];
}

async function seedParent(mounted: MountedRow, id: string): Promise<void> {
  const handle = await mounted.persistence.create(meta(id));
  try {
    await handle.append(twoTurns());
  } finally {
    await handle.close();
  }
}

async function forkChild(
  mounted: MountedRow,
  parentId: string,
  childId: string,
  prefixLength: number,
): Promise<void> {
  const parent = await mounted.persistence.load(SessionId(parentId));
  const prefix = parent.events.slice(0, prefixLength);
  const marker: SessionEvent = {
    type: "session/end-seed",
    seq: SessionSeq(prefixLength),
    time: 1,
    data: { inherited: true },
  };
  const handle = await mounted.persistence.create(
    { ...meta(childId), isSeeded: true },
    {
      inheritedEventCount: SessionLogOffset(prefixLength),
      parentSource: {
        sessionId: SessionId(parentId),
        endSeq: SessionLogOffset(prefixLength),
        events: [...prefix, marker],
      },
    },
  );
  await handle.close();
}

async function archive(mounted: MountedRow, ids: readonly string[]): Promise<void> {
  const table = sessions.table(mounted.persistence.backend.database);
  await table.update({ f_archived_at: 1 }, E.inList(table.f_session_id, [...ids]));
}

async function bridgeCount(mounted: MountedRow, id: string): Promise<number> {
  const table = sessionEvents.table(mounted.persistence.backend.database);
  let total = 0;
  for await (const row of table.select({ n: count() }).where(E.eq(table.f_session_id, id))) {
    total += Number(row.n);
  }
  return total;
}

describe("物化与收桥接行", () => {
  test("删父会话后整理：子会话变成单段（前缀归自己），父的桥接行被收，事件行仍在", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      const before = await mounted.persistence.load(SessionId("c"));
      const statsBefore = await asRdbStore(mounted.persistence).usageReport();

      await archive(mounted, ["p", "c"]);
      const store = asRdbStore(mounted.persistence);
      await store.deleteSession("p");
      // 删除后：桥接行都还在（子会话靠父的桥接行读前缀）。
      expect(await bridgeCount(mounted, "p")).toBe(12);

      const report = await store.organize();

      // ① 子会话变成单段：继承行没了、桥接行 = 前缀 6 + 自己的 1。
      expect(await readInheritance(mounted.persistence.backend.database, "c")).toBeUndefined();
      expect(await logSegmentsOf(mounted.persistence.backend.database, "c")).toEqual([
        { sessionId: "c", fromSeq: 0, toSeq: null },
      ]);
      expect(await bridgeCount(mounted, "c"), "前缀补成自己的行").toBe(7);
      // ② 父的遗留桥接行被收（会话行没了、也没有继承行引用它）。
      expect(await bridgeCount(mounted, "p"), "父的桥接行被收掉").toBe(0);
      // ③ 事件行只留被引用的：父独有的那半个回合（seq 6..11，6 条）唯一的读者是已删的父，被回收；
      //    前缀那 6 条仍被物化后的子会话桥接行引用，留着。
      expect(report.orphanEvents, "只回收父独有的 6 条事件").toBe(6);
      // ④ 读出来逐条相同。
      expect((await mounted.persistence.load(SessionId("c"))).events).toEqual(before.events);
      // ⑤ 统计逐值不变（会话级汇总的口径本来就是「本会话视图」）。
      expect((await asRdbStore(mounted.persistence).usageReport()).totals).toEqual(
        statsBefore.totals,
      );
      // ⑥ 计数进报告。
      expect(report.materializedSessions).toBeGreaterThanOrEqual(1);
      expect(report.prunedBridgeRows).toBeGreaterThanOrEqual(0);
      expect(typeof report.durations?.["materialize"]).toBe("number");
      expect(typeof report.durations?.["prune"]).toBe("number");
    } finally {
      await mounted.dispose();
    }
  });

  test("多级链 A→B→C：物化之后 C 的日志与物化前逐条相同；重跑幂等", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "a");
      await forkChild(mounted, "a", "b", 6);
      // b 再长一个回合（seq 7..12），让 c 的前缀跨两层。
      const handle = await mounted.persistence.open(SessionId("b"), "write");
      try {
        await handle.append(turnLog(7, 2));
      } finally {
        await handle.close();
      }
      await forkChild(mounted, "b", "c", 13);
      const before = await mounted.persistence.load(SessionId("c"));

      const store = asRdbStore(mounted.persistence);
      const first = await store.organize();
      expect(first.materializedSessions, "两层继承各物化一次").toBe(2);
      expect((await mounted.persistence.load(SessionId("c"))).events).toEqual(before.events);
      expect(await logSegmentsOf(mounted.persistence.backend.database, "c")).toHaveLength(1);

      // 重跑：继承行都没了 → 物化是空操作。
      const again = await store.organize();
      expect(again.materializedSessions).toBe(0);
      expect((await mounted.persistence.load(SessionId("c"))).events).toEqual(before.events);
    } finally {
      await mounted.dispose();
    }
  });
});
describe("物化按父的日志视图取行（fork 的 fork）", () => {
  test("物化顺序无关：先物化 C（父还没物化）也逐条相同，前缀在 A 名下也要抄进来", async () => {
    const mounted = await mount();
    try {
      await forkOfFork(mounted);
      const before = await mounted.persistence.load(SessionId("c"));
      const db = mounted.persistence.backend.database;

      // 先把 C 物化掉：此刻它的父 B 还是「两段」（自己的 7 行 + 继承 A 的前 19 条），
      // 按父自己的行取会只抄到 7 行 —— 顺序无关性就卡在这一步。
      expect(await materializePrefix(db, "c")).toBe(true);
      expect(
        (await mounted.persistence.load(SessionId("c"))).events.map((event) => event.seq),
        "先物化 C 也不能丢前缀",
      ).toEqual(before.events.map((event) => event.seq));

      // 再跑完整整理（B 这时才被物化）：C 不该再变。
      await asRdbStore(mounted.persistence).organize();

      const after = await mounted.persistence.load(SessionId("c"));
      expect(after.events.map((event) => ({ seq: event.seq, type: event.type }))).toEqual(
        before.events.map((event) => ({ seq: event.seq, type: event.type })),
      );
      expect(after.events).toHaveLength(before.events.length);
      // 桥接行 = 前缀 19 条 + 自己的 1 条。
      expect(await bridgeCount(mounted, "c")).toBe(20);
      expect(await readInheritance(db, "c")).toBeUndefined();
      expect(await logSegmentsOf(db, "c")).toHaveLength(1);
    } finally {
      await mounted.dispose();
    }
  });
  test("物化只读不删：父与祖父自己的桥接行条数不变", async () => {
    const mounted = await mount();
    try {
      await forkOfFork(mounted);
      const db = mounted.persistence.backend.database;
      const aBefore = await bridgeCount(mounted, "a");
      const bBefore = await bridgeCount(mounted, "b");
      expect(aBefore, "根会话 12 条").toBe(12);
      expect(bBefore, "B 自己只有继承标记 + 一回合 = 7 条").toBe(7);

      // 只物化 C（不跑整理）：父与祖父的行一条都不该动。
      expect(await materializePrefix(db, "c")).toBe(true);
      expect(await bridgeCount(mounted, "a")).toBe(aBefore);
      expect(await bridgeCount(mounted, "b")).toBe(bBefore);
      // C 已经拥有整段前缀（20 = 19 前缀 + 1 自有）。
      expect(await bridgeCount(mounted, "c")).toBe(20);
    } finally {
      await mounted.dispose();
    }
  });
});
describe("孤儿会话回收与收桥接行的顺序", () => {
  test("一次整理就把它自己的桥接行清掉（不用再点第二次）", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "orphan-child");
      const db = mounted.persistence.backend.database;
      // 标成 subagent 且父会话不存在：这就是 `listOrphanSubagentSessions` 的口径。
      const table = sessions.table(db);
      await table.update(
        { f_origin: "subagent", f_parent_session: "missing-parent" },
        E.eq(table.f_session_id, "orphan-child"),
      );
      const before = await bridgeCount(mounted, "orphan-child");
      expect(before, "有桥接行才会暴露顺序问题").toBeGreaterThan(0);

      const report = await asRdbStore(mounted.persistence).organize();

      expect(report.orphanSessions).toBeGreaterThanOrEqual(1);
      // 关键：`sessions` 步排在 `prune` 之前，所以它的桥接行在**这一次**整理里就被收掉了。
      expect(await bridgeCount(mounted, "orphan-child"), "同一次整理就收掉").toBe(0);
      expect(typeof report.durations?.["sessions"]).toBe("number");
    } finally {
      await mounted.dispose();
    }
  });
});
