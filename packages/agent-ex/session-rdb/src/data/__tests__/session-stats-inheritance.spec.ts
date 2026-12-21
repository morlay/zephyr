// 派生统计的口径：**会话级汇总含继承前缀**，而全局总量按事件聚合、不因 fork 翻倍。
//
// 判据（`.agents/designs/20261209-会话日志、派生与继承.md` 的「设计与边界」3）：`t_session_usage` / `t_session_counts` 只由 `rebuild(id)` 写，口径 = 本会话视图；
// `usageReport` 的总量与按天桶来自 `t_event_usage`（一条事件一行）。
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "vitest";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

// 给助手消息补 usage：token 统计（`t_event_usage` / `t_session_usage`）的输入就是它。
function withUsage(events: readonly SessionEvent[], totalTokens: number): SessionEvent[] {
  return events.map((event) =>
    event.type === "assistant/message"
      ? {
          ...event,
          data: {
            ...event.data,
            usage: {
              inputTokens: totalTokens - 1,
              outputTokens: 1,
              cacheReadTokens: 0,
              reasoningTokens: 0,
              totalTokens,
            },
          },
        }
      : event,
  );
}

// 两个带用量的闭合回合（12 条事件，两条 assistant/message 各带一份 usage）。
function twoTurnsWithUsage(totalTokens: number): SessionEvent[] {
  return withUsage([...turnLog(0, 1), ...turnLog(6, 2)], totalTokens);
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

// 一个会话的会话级汇总行（token / 计数各一行时取那一行）：没有行就用这个会话的 id 直接失败，
// 免得「没算出来」被后面对 undefined 的取值掩盖成另一种错。
async function sessionRow(mounted: MountedRow, id: string) {
  const report = await asRdbStore(mounted.persistence).usageReport();
  const row = report.sessions.find((entry) => entry.sessionId === id);
  if (row === undefined) throw new Error("会话 " + id + " 没有汇总行");
  return row;
}

describe("派生统计：会话级汇总含继承前缀", () => {
  test("fork 之后全局总量不翻倍，子会话的会话行与父会话一致", async () => {
    const mounted = await mount();
    try {
      const parentLog = twoTurnsWithUsage(100);
      const handle = await mounted.persistence.create(meta("p"));
      try {
        await handle.append(parentLog);
      } finally {
        await handle.close();
      }
      const store = asRdbStore(mounted.persistence);
      const before = await store.usageReport();
      expect(before.totals["totalTokens"], "父会话自己的消耗").toBe(200);

      // 切点 = 前缀 6 条（第一回合）：子会话继承这一段的消耗。
      await forkChild(mounted, "p", "c", 6);

      const after = await store.usageReport();
      // 全局总量来自 `t_event_usage`（一条事件一行，父子共享同一条）：fork 不产生第二份消耗。
      expect(after.totals["totalTokens"], "全局总量不因 fork 翻倍").toBe(
        before.totals["totalTokens"],
      );

      const parent = await sessionRow(mounted, "p");
      const child = await sessionRow(mounted, "c");
      // 会话级：子会话的账 = 父会话视图里它继承到的那一段（第一回合里的一条 assistant/message = 100）。
      expect(child["totalTokens"], "子会话含继承前缀的消耗").toBe(100);
      expect(parent["totalTokens"]).toBe(200);
      expect(child["turns"], "继承前缀的回合也记进子会话的计数").toBe(1);
      expect(parent["turns"]).toBe(2);
    } finally {
      await mounted.dispose();
    }
  });
});
