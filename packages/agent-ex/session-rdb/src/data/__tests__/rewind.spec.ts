// 就地截断（rewind）：软删 `[atSeq, head]`、连带修剪子会话、前缀内拒绝、恢复与「已被占用」判据。
//
// 设计见 `.agents/designs/20261209-会话日志、派生与继承.md` 的「就地截断（rewind）与软删」。
import { E } from "@morlay/zephyr-rdb";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { events, sessionEvents, sessions } from "../entities/index.ts";
import { bridgeAtSeq, readInheritance } from "../store/inheritance.ts";
import { orphanInboxSpliceSeqs } from "../store/read-view/inbox.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

async function seedTwoTurns(mounted: MountedRow, id: string): Promise<void> {
  const handle = await mounted.persistence.create(meta(id));
  try {
    await handle.append([...turnLog(0, 1), ...turnLog(6, 2)]);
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

describe("就地截断（rewind）", () => {
  test("截断到第二回合起点：seq 从切点连续、软删行还在但读不到", async () => {
    const mounted = await mount();
    try {
      await seedTwoTurns(mounted, "rw");
      const store = asRdbStore(mounted.persistence);
      const before = await mounted.persistence.load(SessionId("rw"));

      const outcome = await store.rewindSession("rw", 6);

      expect(outcome.keptLength, "配平后保留 6 条（第二回合的 turn/start 起被砍）").toBe(6);
      expect(outcome.softDeletedEvents).toBeGreaterThan(0);
      const after = await mounted.persistence.load(SessionId("rw"));
      expect(after.events.map((event) => event.seq), "读出来只剩前 6 条且从 0 连续").toEqual([
        0, 1, 2, 3, 4, 5,
      ]);
      expect(after.events.length).toBeLessThan(before.events.length);

      // 墓碑还在（软删不是真删）：行数不变、`f_deleted_at` 非零。
      const table = sessionEvents.table(mounted.persistence.backend.database);
      let total = 0;
      let tombstones = 0;
      for await (const row of table
        .select({ n: E.countIf(E.gt(table.f_deleted_at, 0)) })
        .where(E.eq(table.f_session_id, "rw"))) {
        tombstones = row.n;
      }
      for await (const row of table.select({ n: E.countIf(E.always()) }).where(E.eq(table.f_session_id, "rw"))) {
        total = row.n;
      }
      expect(tombstones).toBeGreaterThan(0);
      expect(total, "墓碑没被删").toBeGreaterThan(6);
      expect(await bridgeAtSeq(mounted.persistence.backend.database, "rw", 6)).toBeUndefined();
    } finally {
      await mounted.dispose();
    }
  });

  test("切点落在继承前缀里：SESSION_REWIND_IN_PREFIX，一行没动", async () => {
    const mounted = await mount();
    try {
      await seedTwoTurns(mounted, "rw-parent");
      await forkChild(mounted, "rw-parent", "rw-child", 6);
      const store = asRdbStore(mounted.persistence);
      const before = await mounted.persistence.load(SessionId("rw-child"));

      await expect(store.rewindSession("rw-child", 3)).rejects.toMatchObject({
        code: "SESSION_REWIND_IN_PREFIX",
      });
      expect((await mounted.persistence.load(SessionId("rw-child"))).events).toEqual(before.events);
      expect(await readInheritance(mounted.persistence.backend.database, "rw-child")).toBeDefined();
    } finally {
      await mounted.dispose();
    }
  });

  test("恢复：没写新事件时能还原；写了之后 SESSION_REWIND_TAKEN", async () => {
    const mounted = await mount();
    try {
      await seedTwoTurns(mounted, "rw-restore");
      const store = asRdbStore(mounted.persistence);
      const before = await mounted.persistence.load(SessionId("rw-restore"));

      const trimmed = await store.rewindSession("rw-restore", 6);
      expect(trimmed.keptLength).toBe(6);
      const restored = await store.rewindSession("rw-restore", 6, { restore: true });
      expect(restored.keptLength, "还回整段").toBe(before.events.length);
      expect((await mounted.persistence.load(SessionId("rw-restore"))).events).toEqual(before.events);

      // 再截一次，然后写一条新事件：恢复必须被拒（否则就是半还原）。
      // 切点是第二轮的起点（保留段尾部是 `turn/end`）：配平不动它，切点与配平后的保留长度同一个数。
      const cut = await store.rewindSession("rw-restore", 6);
      expect(cut.keptLength).toBe(6);
      await mounted.persistence.append(SessionId("rw-restore"), [turnLog(6, 2)[0]!]);
      await expect(
        store.rewindSession("rw-restore", 6, { restore: true }),
      ).rejects.toMatchObject({ code: "SESSION_REWIND_TAKEN" });
    } finally {
      await mounted.dispose();
    }
  });
});
describe("rewind 的两条边界", () => {
  test("atSeq 超出 [0, head + 1]：SESSION_REWIND_OUT_OF_RANGE", async () => {
    const mounted = await mount();
    try {
      await seedTwoTurns(mounted, "rw-range");
      const store = asRdbStore(mounted.persistence);
      const head = (await mounted.persistence.load(SessionId("rw-range"))).events.length - 1;

      await expect(store.rewindSession("rw-range", head + 2)).rejects.toMatchObject({
        code: "SESSION_REWIND_OUT_OF_RANGE",
      });
      await expect(store.rewindSession("rw-range", -1)).rejects.toMatchObject({
        code: "SESSION_REWIND_OUT_OF_RANGE",
      });
    } finally {
      await mounted.dispose();
    }
  });

  test("catalog 里的子会话连带软删（递归到孙），它们的继承行没了", async () => {
    const mounted = await mount();
    try {
      await seedTwoTurns(mounted, "rw-cat");
      // 子会话：从父 fork 出来（有继承行），父日志里再补一条 `subagent/catalog` 指到它。
      await forkChild(mounted, "rw-cat", "rw-cat-child", 6);
      await forkChild(mounted, "rw-cat-child", "rw-cat-grand", 6);
      const db = mounted.persistence.backend.database;
      const eventsTable = events.table(db);
      const links = sessionEvents.table(db);
      // 父在 seq 6 之后写一条 catalog（`f_data` 里带 childId，与真机形状一致）。
      await eventsTable.insert({
        f_event_id: "catalog-event",
        f_parent_id: "",
        f_type: "subagent/catalog",
        f_kind: "subagent",
        f_role: "",
        f_name: "",
        f_action_id: "",
        f_encoding: "json",
        f_data: JSON.stringify({ data: { childId: "rw-cat-child" } }),
        f_created_at: 1,
      });
      const catalogSeq = (await mounted.persistence.load(SessionId("rw-cat"))).events.length;
      await links.insert({
        f_session_id: "rw-cat",
        f_event_id: "catalog-event",
        f_sequence: catalogSeq,
        f_surface_op: null,
      });

      const store = asRdbStore(mounted.persistence);
      const outcome = await store.rewindSession("rw-cat", catalogSeq);

      expect(outcome.softDeletedSessions, "子与孙都被连带修剪").toEqual(
        expect.arrayContaining(["rw-cat-child"]),
      );
      const sessionRows = sessions.table(db);
      const deletedAtOf = async (id: string): Promise<number> => {
        for await (const row of sessionRows
          .select({ at: sessionRows.f_deleted_at })
          .where(E.eq(sessionRows.f_session_id, id))) {
          return Number(row.at);
        }
        return 0;
      };
      expect(await deletedAtOf("rw-cat-child"), "子会话被标软删").toBeGreaterThan(0);
      expect(await deletedAtOf("rw-cat-grand"), "孙会话也被标软删").toBeGreaterThan(0);
      expect(await readInheritance(db, "rw-cat-child"), "子会话的继承行没了").toBeUndefined();
      expect(await readInheritance(db, "rw-cat-grand"), "孙会话的继承行也没了").toBeUndefined();
    } finally {
      await mounted.dispose();
    }
  });
});
describe("截断之后的 inbox 配平", () => {
  test("撤回第二轮之后，读出来的日志里没有指向墓碑的 splice", async () => {
    const mounted = await mount();
    try {
      await seedTwoTurns(mounted, "rw-inbox");
      const store = asRdbStore(mounted.persistence);
      await store.rewindSession("rw-inbox", 6);

      // 读面自己会按活行重放 inbox 并对「插入项指向已撤掉的消息」的 splice 做兜底，
      // 所以判据直接问读出来的那一段：`orphanInboxSpliceSeqs` 必须为空。
      const log = (await store.load(SessionId("rw-inbox"))).events;
      expect([...orphanInboxSpliceSeqs(log)], "没有指向墓碑的 splice").toEqual([]);
    } finally {
      await mounted.dispose();
    }
  });
});
