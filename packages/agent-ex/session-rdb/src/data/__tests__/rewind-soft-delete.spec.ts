// rewind（就地截断）软删的三条判据：唯一约束是三元、继承行带切点事件 id、读路径滤掉墓碑。
//
// 设计见 `.agents/adrs/20261210-rewind走就地截断与软删.md` 与 `.agents/designs/20261209-会话日志、派生与继承.md` 的「行为与边界」2。
import { E } from "@morlay/zephyr-rdb";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { sessionEvents } from "../entities/index.ts";
import { bridgeAtSeq, readInheritance } from "../store/inheritance.ts";
import { incompletePrefixes } from "../store/prefix-completeness.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

async function seedParent(mounted: MountedRow, id: string): Promise<void> {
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

// 把某会话从 `fromSeq` 起的桥接行标成墓碑（rewind 的软删形态；r4 才写真正的入口）。
async function tombstoneFrom(
  mounted: MountedRow,
  id: string,
  fromSeq: number,
  at: number,
): Promise<void> {
  const table = sessionEvents.table(mounted.persistence.backend.database);
  await table.update(
    { f_deleted_at: at },
    E.and(E.eq(table.f_session_id, id), E.gte(table.f_sequence, fromSeq)),
  );
}

describe("r1 桥接行软删", () => {
  test("同 session 同 seq 的两条**活**行撞唯一约束；软删行可以与活行并存", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      const db = mounted.persistence.backend.database;
      const table = sessionEvents.table(db);
      // 活行之间重复：撞约束。
      await expect(
        table.insert({
          f_session_id: "p",
          f_event_id: "dup-event",
          f_sequence: 3,
          f_deleted_at: 0,
        }),
      ).rejects.toThrow(/UNIQUE/i);
      // 先软删，再插同 seq 的活行：成功（三次元约束把墓碑让开）。
      await tombstoneFrom(mounted, "p", 3, Date.now());
      await table.insert({
        f_session_id: "p",
        f_event_id: "rewritten-event",
        f_sequence: 3,
        f_deleted_at: 0,
      });
      let live = 0;
      for await (const row of table
        .select({ n: E.countIf(E.eq(table.f_deleted_at, 0)) })
        .where(E.and(E.eq(table.f_session_id, "p"), E.eq(table.f_sequence, 3)))) {
        live = row.n;
      }
      expect(live, "同一 seq 上只有一条活行").toBe(1);
    } finally {
      await mounted.dispose();
    }
  });
});

describe("迁移之后索引的形态", () => {
  test("普通索引不是唯一索引（fork 的前缀共享要求多条会话引用同一个 f_event_id）", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      // 两个会话引用同一个事件：唯一索引会在这里撞。
      const db = mounted.persistence.backend.database;
      const table = sessionEvents.table(db);
      let eventId: string | undefined;
      for await (const row of table.select({ id: table.f_event_id }).limit(1)) {
        eventId = row.id;
      }
      expect(eventId).toBeDefined();
      await table.insert({
        f_session_id: "other",
        f_event_id: String(eventId),
        f_sequence: 0,
        f_deleted_at: 0,
      });
    } finally {
      await mounted.dispose();
    }
  });
});

describe("r2 读路径过滤软删行", () => {
  test("整段读与 bridgeAtSeq 都看不到墓碑", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      const before = await mounted.persistence.load(SessionId("p"));
      await tombstoneFrom(mounted, "p", 6, Date.now());
      const after = await mounted.persistence.load(SessionId("p"));
      expect(after.events.length, "撤掉的那一回合读不到了").toBeLessThan(before.events.length);
      expect(await bridgeAtSeq(mounted.persistence.backend.database, "p", 6)).toBeUndefined();
    } finally {
      await mounted.dispose();
    }
  });
});

describe("r3 继承行身份", () => {
  test("fork 之后继承行带上切点事件 id；父在切点换一条事件后报前缀不完整", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      const db = mounted.persistence.backend.database;
      const inheritance = await readInheritance(db, "c");
      const at = await bridgeAtSeq(db, "p", 5);
      expect(inheritance?.uptoEventId, "切点事件 id 写进去了").toBe(at?.fEventId);

      // 父在切点那一格换成另一条事件（先软删再写活行）：身份对不上 → 同一个码。
      await tombstoneFrom(mounted, "p", 5, Date.now());
      const table = sessionEvents.table(db);
      await table.insert({
        f_session_id: "p",
        f_event_id: "swapped",
        f_sequence: 5,
        f_deleted_at: 0,
      });
      expect((await incompletePrefixes(db)).map((row) => row.child)).toContain("c");
    } finally {
      await mounted.dispose();
    }
  });
});
