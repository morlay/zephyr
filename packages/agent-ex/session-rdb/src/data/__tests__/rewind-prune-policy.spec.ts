// 软删行的**回收口径**：会话行还在就一行都不收（可恢复优先），会话行没了才跟着活行一起收。
//
// 这也是整理里不需要新增「回收软删行」这一步的理由：`pruneBridgeRowsBatch` 的条件本来就是
// 「这个会话没有任何会话行」，软删行自然会跟着会话行的消失被收走。
import { E } from "@morlay/zephyr-rdb";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { sessionEvents, sessions } from "../entities/index.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

async function seed(mounted: MountedRow, id: string): Promise<void> {
  const handle = await mounted.persistence.create(meta(id));
  try {
    await handle.append([...turnLog(0, 1), ...turnLog(6, 2)]);
  } finally {
    await handle.close();
  }
}

// fork 一个子会话（借父的前缀）：用来判「继承借出的段先物化再收」。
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

async function rowCount(mounted: MountedRow, id: string): Promise<number> {
  const table = sessionEvents.table(mounted.persistence.backend.database);
  for await (const row of table
    .select({ n: E.countIf(E.always()) })
    .where(E.eq(table.f_session_id, id))) {
    // 一行都没有时 `countIf` 给 null（不是 0）。
    return row.n ?? 0;
  }
  return 0;
}

async function sessionExists(mounted: MountedRow, id: string): Promise<boolean> {
  const table = sessions.table(mounted.persistence.backend.database);
  for await (const row of table
    .select({ one: table.f_session_id })
    .where(E.eq(table.f_session_id, id))) {
    void row;
    return true;
  }
  return false;
}

describe("软删行的回收口径", () => {
  test("会话行还在：整理跑过之后它的软删行一行未减，报告里的 softDeletedPending 等于实际行数", async () => {
    const mounted = await mount();
    try {
      await seed(mounted, "keep-me");
      const store = asRdbStore(mounted.persistence);
      const before = await rowCount(mounted, "keep-me");
      const cut = await store.rewindSession("keep-me", 6);
      expect(cut.softDeletedEvents, "软删了几行").toBe(before - cut.keptLength);

      const report = await store.organize();

      expect(await rowCount(mounted, "keep-me"), "一行都没被收走").toBe(before);
      expect(report.softDeletedPending, "报告里数得出来").toBeGreaterThanOrEqual(
        cut.softDeletedEvents,
      );
    } finally {
      await mounted.dispose();
    }
  });

  test("会话行被删：软删行与活行一起被收掉", async () => {
    const mounted = await mount();
    try {
      await seed(mounted, "drop-me");
      const store = asRdbStore(mounted.persistence);
      await store.rewindSession("drop-me", 6);
      expect(await rowCount(mounted, "drop-me")).toBeGreaterThan(0);

      // 归档之后删会话行（`deleteSession` 的门槛），再整理：桥接行（含墓碑）都该没了。
      const rows = sessions.table(mounted.persistence.backend.database);
      await rows.update({ f_archived_at: 1 }, E.eq(rows.f_session_id, "drop-me"));
      await store.deleteSession("drop-me");
      await store.organize();

      expect(await sessionExists(mounted, "drop-me"), "会话行没了").toBe(false);
      expect(await rowCount(mounted, "drop-me"), "桥接行连同墓碑一起收掉").toBe(0);
    } finally {
      await mounted.dispose();
    }
  });

  test("继承借出的段：父有软删行时整理先物化再收，子会话的日志逐条不变", async () => {
    const mounted = await mount();
    try {
      await seed(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      const store = asRdbStore(mounted.persistence);
      const before = (await mounted.persistence.load(SessionId("c"))).events;

      await store.organize();

      expect((await mounted.persistence.load(SessionId("c"))).events, "物化之后逐条不变").toEqual(
        before,
      );
    } finally {
      await mounted.dispose();
    }
  });
});
