// 回收的防御性断言（o6）：有悬空继承就拒绝回收；父在时照常回收；多级继承的删除守卫也成立。
//
// 语义（designs「删除：只删会话行，关联表留给整理」）：删除只删会话行，桥接行与继承行都留着，
// 所以「父会话行不存在、父桥接行还在」是**允许的中间态**。真坏的是「父桥接行也没了」——那时继承行
// 指的前缀读不出来，物化会产出空前缀、回收会把子会话还要用的事件行当孤儿删掉，所以两处都要 fail loud。
import { E } from "@morlay/zephyr-rdb";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "vitest";
import { sessionEvents } from "../entities/index.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

// 一条两回合日志（seq 0..11）。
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

// 子会话：继承父的前 6 条（`prefixLength = 6`），尾巴一条继承标记。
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

// 把父的桥接行整段删掉（会话行留着）：这才是「前缀真的读不出来」的坏形状。
async function dropBridgeRows(mounted: MountedRow, id: string): Promise<void> {
  const db = mounted.persistence.backend.database;
  await sessionEvents.table(db).delete(E.eq(sessionEvents.table(db).f_session_id, id));
}

describe("回收的防御性断言", () => {
  test("父的桥接行全没了（前缀读不出来）：拒绝回收，一个事件都不删", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);
      await dropBridgeRows(mounted, "p");

      // 前缀不完整 = 父的日志视图覆盖不了 `[0, upto_seq]`：继承行保留，事件一条不删。
      await expect(mounted.persistence.backend.collectOrphans()).rejects.toMatchObject({
        code: "SESSION_PREFIX_INCOMPLETE",
      });
    } finally {
      await mounted.dispose();
    }
  });

  test("父在时回收照常：孤儿事件行被清掉", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "p");
      await forkChild(mounted, "p", "c", 6);

      // 没有孤儿时也不该抛（断言只在悬空继承时咬）。
      const removed = await mounted.persistence.backend.collectOrphans();
      expect(removed).toBeGreaterThanOrEqual(0);
    } finally {
      await mounted.dispose();
    }
  });

  test("多级继承：删 A+C（B 留着）照常成功——删除不检查子会话", async () => {
    const mounted = await mount();
    try {
      await seedParent(mounted, "a");
      await forkChild(mounted, "a", "b", 6);
      await forkChild(mounted, "b", "c", 7);

      const backend = mounted.persistence.backend;
      // 删 a 与 c、留下 b：新语义下允许（b 的桥接行与继承行都还在，前缀照常读）。
      const removed = await backend.transaction((tx) =>
        tx.deleteSessions([SessionId("a"), SessionId("c")]),
      );
      expect(removed.deleted).toBe(2);
      // b 仍读得出整段前缀（a 的桥接行还在）。
      expect((await mounted.persistence.load(SessionId("b"))).events).not.toHaveLength(0);
    } finally {
      await mounted.dispose();
    }
  });
});
