// 切点 / 重放范围 / 闭合的判据：手写日志进，手写的字面量出（期望值不从被测代码推）。
//
// 四种切点形态（`.agents/designs/20261210-编辑动作的切点与重放.md` 的「行为与边界」1）、排除法的重放范围、闭合的构造、压缩事务的重编号各占一条用例；
// 每一处改回旧姿态都会让这里红（规格的「变异判据」）。
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { assistantMessage, eventOf, headerEvent, userMessage } from "@morlay/dsh-session/testing";
import { describe, expect, storedEventOf, test } from "@morlay/session-rdb/testing";
import { cutOf } from "../cut.ts";

// 一条上游将来才有的类型（本包不认识）：重放范围是排除法，所以它默认在写回清单里。
function unknownFutureEvent(seq: number): SessionEvent {
  return storedEventOf({ type: "plugin:future-thing", seq, time: seq, data: { payload: true } });
}

// 两轮闭合 + 目标轮：轮间与轮内都夹着配置 / 请求头 / 队伍 / 上下文注入，轮内还夹着工具事件族。
function sessionLog(): SessionEvent[] {
  return [
    ...turn(0, 1), // seq 0..5
    unknownFutureEvent(6),
    storedEventOf({
      type: "model/selection",
      seq: 7,
      time: 7,
      data: { provider: "mock", model: "mock" },
    }),
    headerEvent(8),
    // 第 2 轮：轮内先写配置 / 请求头 / 队伍 / todo，再进第一步
    eventOf("turn/start", 9, { turn: 2 }),
    headerEvent(10),
    storedEventOf({ type: "plan/mode", seq: 11, time: 11, data: { active: true } }),
    storedEventOf({
      type: "team/task",
      seq: 12,
      time: 12,
      data: { version: 2, teamId: "team-1", task: { id: "t-1", title: "task" } },
    }),
    storedEventOf({ type: "todo/write", seq: 13, time: 13, data: { todos: [] } }),
    eventOf("step/start", 14, { turn: 2, step: 1 }),
    userMessage(15, "q2", "turn 2 input"),
    assistantMessage(16, 2, 1, "q2-a", "answer to turn 2 input"),
    eventOf("step/end", 17, { turn: 2, step: 1 }),
    eventOf("step/start", 18, { turn: 2, step: 2 }),
    userMessage(19, "q2-followup", "turn 2 followup"),
    storedEventOf({
      type: "tool/call",
      seq: 20,
      time: 20,
      data: { turn: 2, step: 2, callId: "c-1", name: "read", arguments: "{}" },
    }),
    storedEventOf({
      type: "tool/result",
      seq: 21,
      time: 21,
      data: {
        turn: 2,
        step: 2,
        message: { id: "c-1-r", role: "tool", content: [], toolCallId: "c-1" },
      },
    }),
    assistantMessage(22, 2, 2, "q2-a2", "answer to followup"),
    eventOf("step/end", 23, { turn: 2, step: 2 }),
    eventOf("turn/end", 24, { turn: 2, reason: { kind: "completed" } }),
    // 轮外消息：不在任何一轮里
    userMessage(25, "q-outside", "outside any turn"),
    ...turn(26, 3), // seq 26..31
  ];
}

// 一个闭合回合（`turn/start` → `step/start` → 用户 → 助手 → `step/end` → `turn/end`）：6 条。
function turn(base: number, number: number): SessionEvent[] {
  return [
    eventOf("turn/start", base, { turn: number }),
    eventOf("step/start", base + 1, { turn: number, step: 1 }),
    userMessage(base + 2, `q${String(number)}`, `turn ${String(number)} input`),
    assistantMessage(base + 3, number, 1, `q${String(number)}-a`, "answer"),
    eventOf("step/end", base + 4, { turn: number, step: 1 }),
    eventOf("turn/end", base + 5, { turn: number, reason: { kind: "completed" } }),
  ];
}

describe("cutOf：锚点是本轮的 turn/start（输入已提交、还没有 user/message）", () => {
  // 真机形态：输入进了 inbox（`agent/inbox/spliced`）、`turn/start` 也写了，但 turn 在 step 之前就结束
  // （准入失败），所以日志里**没有** `user/message`。上游界面把这条已提交的输入投影成用户消息，
  // 锚点报的是 `turn/start` 的 seq。
  function pendingInputLog(): SessionEvent[] {
    return [
      ...turn(0, 1), // seq 0..5
      storedEventOf({
        type: "agent/inbox/spliced",
        seq: 6,
        time: 6,
        data: {
          target: "next-turn",
          start: 0,
          inserted: [{ content: [{ type: "text", text: "hi" }] }],
        },
      }),
      eventOf("turn/start", 7, { turn: 2 }),
      storedEventOf({
        type: "agent/inbox/spliced",
        seq: 8,
        time: 8,
        data: { target: "next-turn", start: 0, removedCount: 1, inserted: [] },
      }),
      eventOf("turn/end", 9, { turn: 2, reason: { kind: "completed" } }),
    ];
  }

  test("切点退到前一轮 turn/end 之后，那条已提交的输入随被撤的一段一起丢（不会被重试复活）", () => {
    const cut = cutOf(pendingInputLog(), 7);

    // 轮首规则：本轮（turn 2）没有更早的用户消息，所以退到 turn 1 的 `turn/end`（seq 5）之后。
    expect(cut.atSeq).toBe(6);
    expect(cut.targetSeq).toBe(7);
    // 重放区间 [6, 7) 里只有那条 inbox 事件：轮结构之外它就属于轮正文之外的那一类，按排除法丢掉。
    expect(cut.suffix).toEqual([]);
  });

  test("锚点是本轮那条入队输入（inbox spliced）时同样退到轮首，切点与用 turn/start 当锚点一致", () => {
    // 上游界面把已提交的输入投影成用户消息，锚点可能是**入队事件自己**的 seq（真机见过 seq 7 这种形态）。
    const cut = cutOf(pendingInputLog(), 6);

    expect(cut.atSeq).toBe(6);
    expect(cut.targetSeq).toBe(6);
    // 入队事件在重放区间 [6, 7) 里，按排除法丢掉：重试时不会再投一次。
    expect(cut.suffix).toEqual([]);
  });

  test("锚点既不是用户消息、也不是 turn/start / 入队输入时仍然拒绝", () => {
    for (const seq of [3, 9]) {
      expect(() => cutOf(pendingInputLog(), seq)).toThrow(
        expect.objectContaining({ code: "SESSION_EDIT_TARGET_NOT_FOUND" }),
      );
    }
  });
});
describe("cutOf：切点三种形态", () => {
  test("轮内第二条：保留到该消息自身，并补一条 interrupted 闭合（turn 是保留段最后一个 turn/start 的 turn）", () => {
    const cut = cutOf(sessionLog(), 19);

    // 切点落在消息自身（不是轮首）：配平把目标那一步的 `step/start`（seq 18，它的 `step/end` 在切点之后）
    // 一并丢掉，所以是 18 而不是 19。
    expect(cut.atSeq).toBe(18);
    expect(cut.targetSeq).toBe(19);
    expect(cut.suffix).toEqual([
      { type: "turn/end", data: { turn: 2, reason: { kind: "interrupted" } } },
    ]);
  });

  test("轮内第一条：退到前一轮 turn/end 之后，轮内的配置 / 请求头 / 队伍 / 上下文注入按原序写回", () => {
    const cut = cutOf(sessionLog(), 15);

    // 前一轮的 turn/end 在 seq 5。
    expect(cut.atSeq).toBe(6);
    // 排除法：轮结构与轮正文一条都不在，其余按原序（未知类型默认在内）。
    expect(cut.suffix.map((event) => event.type)).toEqual([
      "plugin:future-thing",
      "model/selection",
      "request/header",
      "request/header",
      "plan/mode",
      "team/task",
      "todo/write",
    ]);
    // 保留段尾部是已闭合的上一轮：不补闭合。
    expect(cut.suffix.some((event) => event.type === "turn/end")).toBe(false);
  });

  test("首轮第一条：保留到 0，重放开启的第一轮因此是 1；配置跟着写回", () => {
    const cut = cutOf(sessionLog(), 2);

    expect(cut.atSeq).toBe(0);
    // 保留段为空 ⇒ 日志里一份 header 都不剩。配置不随轮丢：把被撤那段里的第一份（seq 8）写回。
    expect(cut.suffix).toEqual([{ type: "request/header", data: headerEvent(8).data }]);
  });

  test("轮外消息：同样保留到该消息自身（退轮首会连它之前的已落定内容一起删）", () => {
    const cut = cutOf(sessionLog(), 25);

    expect(cut.atSeq).toBe(25);
    expect(cut.suffix).toEqual([]);
  });
});

describe("cutOf：目标不是人发的用户消息", () => {
  test("助手消息 / 未知类型 / 越界的 seq 一律 SESSION_EDIT_TARGET_NOT_FOUND", () => {
    const events = sessionLog();
    for (const target of [3, 6, 999]) {
      expect(() => cutOf(events, target), `seq ${String(target)}`).toThrow(
        expect.objectContaining({ code: "SESSION_EDIT_TARGET_NOT_FOUND" }),
      );
    }
  });
});

// 压缩事务：跨轮的压缩夹在目标轮里，写回时它的 seq 引用按新位置重算。
function compactedLog(shadowedSeqs: readonly number[]): SessionEvent[] {
  return [
    ...turn(0, 1), // seq 0..5
    ...turn(6, 2), // seq 6..11
    headerEvent(12),
    eventOf("turn/start", 13, { turn: 3 }),
    eventOf("step/start", 14, { turn: 3, step: 1 }),
    storedEventOf({
      type: "compaction/start",
      seq: 15,
      time: 15,
      data: { compactionId: "c-1", turn: 3 },
    }),
    storedEventOf({
      type: "compaction/summary",
      seq: 16,
      time: 16,
      data: {
        compactionId: "c-1",
        summary: [{ type: "text", text: "summary" }],
        shadowedRange: { start: 2, end: 9 },
        shadowedSeqs,
        shadowedTokenCount: 42,
        provider: "mock",
        model: "mock",
      },
    }),
    storedEventOf({
      type: "user/message",
      seq: 17,
      time: 17,
      data: {
        id: "checkpoint",
        role: "user",
        content: [{ type: "text", text: "summary" }],
        source: { kind: "compact-checkpoint", compactionId: "c-1" },
      },
      surfaceOp: { op: "replace", startSeq: 2, endSeq: 9 },
    }),
    storedEventOf({
      type: "compaction/end",
      seq: 18,
      time: 18,
      data: { compactionId: "c-1", turn: 3 },
    }),
    userMessage(19, "q3", "turn 3 input"),
    assistantMessage(20, 3, 1, "q3-a", "answer to turn 3 input"),
    eventOf("step/end", 21, { turn: 3, step: 1 }),
    // 目标轮是**已闭合**的一轮（编辑的常见形状）：配平于是停在前一轮 turn/end 之后。
    eventOf("turn/end", 22, { turn: 3, reason: { kind: "completed" } }),
  ];
}

describe("cutOf：压缩事务的重编号", () => {
  test("写回时事务自身的 seq 引用按新位置重算（轮结构被删 → 整组前移 2 格）", () => {
    const cut = cutOf(compactedLog([2, 3, 8, 9]), 19);

    // 前一轮的 turn/end 在 seq 11；目标轮里两条轮结构被删，事务从 15..18 挪到 13..16。
    expect(cut.atSeq).toBe(12);
    expect(cut.suffix.map((event) => event.type)).toEqual([
      "request/header",
      "compaction/start",
      "compaction/summary",
      "user/message",
      "compaction/end",
    ]);

    // 开 / 收标记写回时是 standalone：它已经不在任何轮里了。
    expect(cut.suffix[1]).toEqual({
      type: "compaction/start",
      data: { compactionId: "c-1", turn: null },
    });
    expect(cut.suffix[4]).toEqual({
      type: "compaction/end",
      data: { compactionId: "c-1", turn: null },
    });

    // 计量事件：影子范围指向保留前缀（seq 不变），影子序号同样不变。
    expect(cut.suffix[2]?.data).toMatchObject({
      shadowedRange: { start: 2, end: 9 },
      shadowedSeqs: [2, 3, 8, 9],
    });

    // 替换消息：替换区间不变，来源序号里本事务自己的两条换成了新位置。
    expect(cut.suffix[3]?.surfaceOp).toEqual({ op: "replace", startSeq: 2, endSeq: 9 });
    expect(cut.suffix[3]?.sourceEventSeqs).toEqual([13, 14, 2, 3, 8, 9]);
  });

  test("引用了被截掉的事件的压缩整组不写回（半截事务的引用没法重算）", () => {
    // 影子序号里含目标消息自己（seq 19）：它在 [atSeq, target) 之外，写回去会指向不存在的事件。
    const cut = cutOf(compactedLog([2, 3, 8, 9, 19]), 19);

    expect(cut.atSeq).toBe(12);
    expect(cut.suffix.map((event) => event.type)).toEqual(["request/header"]);
  });
});

describe("cutOf：不变量", () => {
  test("atSeq 落在 [0, head + 1]", () => {
    const events = sessionLog();
    for (const target of [2, 15, 19, 25]) {
      const cut = cutOf(events, target);
      expect(cut.atSeq, `seq ${String(target)}`).toBeGreaterThanOrEqual(0);
      expect(cut.atSeq).toBeLessThanOrEqual(events.length);
    }
  });

  test("闭合那条的 turn 等于保留段最后一个 turn/start 的 turn", () => {
    const cut = cutOf(sessionLog(), 19);
    const kept = sessionLog().slice(0, cut.atSeq);
    const lastStart = kept.findLast((event) => event.type === "turn/start");
    const closer = cut.suffix.at(-1);
    expect(closer?.type).toBe("turn/end");
    expect(closer?.data).toMatchObject({
      turn: lastStart?.type === "turn/start" ? lastStart.data.turn : -1,
    });
  });
});

// 切点之后**悬空**的 `step/start`（`turn/end` 之前没有它的 `step/end`）：写口会配平，`cutOf` 必须先算同一步。
// 这一份是「轮内第二条 + 本轮最后一步还没收尾」，也就是 agent 正在跑时用户点了撤回。
function unbalancedLog(): SessionEvent[] {
  return [
    ...turn(0, 1), // seq 0..5
    eventOf("turn/start", 6, { turn: 2 }),
    eventOf("step/start", 7, { turn: 2, step: 1 }),
    userMessage(8, "u2-q2a", "turn 2 first input"),
    assistantMessage(9, 2, 1, "u2-q2a-a", "answer 1"),
    eventOf("step/end", 10, { turn: 2, step: 1 }),
    eventOf("step/start", 11, { turn: 2, step: 2 }),
    userMessage(12, "u2-q2b", "turn 2 second input"),
    assistantMessage(13, 2, 2, "u2-q2b-a", "answer 2"),
    eventOf("step/end", 14, { turn: 2, step: 2 }),
    eventOf("step/start", 15, { turn: 2, step: 3 }),
    assistantMessage(16, 2, 3, "u2-c", "streaming answer"),
  ];
}

describe("cutOf：配平", () => {
  test("切点之后的悬空 step/start：atSeq 是配平后的长度（与写口的 keptLength 同一口径）", () => {
    const cut = cutOf(unbalancedLog(), 12);

    // 原始切点是 12（消息自身）；配平丢掉悬空的 `step/start`（seq 11：它那一步的 `step/end` 在切点之后），
    // 落到 11。
    expect(cut.atSeq).toBe(11);
    // 保留段尾部是未闭合的本轮（turn/start 在 6）：补一条闭合。
    expect(cut.suffix).toEqual([
      { type: "turn/end", data: { turn: 2, reason: { kind: "interrupted" } } },
    ]);
  });
});
describe("cutOf：投递状态不写回", () => {
  // 真机形状：`session/prompt` 的入队（`agent/inbox/spliced`）落在 `turn/start` 之前。把这条事件当「其余事件」
  // 写回，等于把已经投递过的输入复活——队列里凭空多一条，下一轮被领走，同一条用户消息被重发多次。
  function logWithInbox(): SessionEvent[] {
    return [
      eventOf("turn/start", 0, { turn: 1 }),
      userMessage(1, "q1", "first"),
      assistantMessage(2, 1, 1, "a1", "answer"),
      eventOf("turn/end", 3, { turn: 1, reason: { kind: "completed" } }),
      storedEventOf({
        type: "agent/inbox/spliced",
        seq: 4,
        time: 4,
        data: { target: "next-turn", start: 0, inserted: [] },
      }),
      eventOf("turn/start", 5, { turn: 2 }),
      userMessage(6, "q2", "second"),
      eventOf("turn/end", 7, { turn: 2, reason: { kind: "completed" } }),
    ];
  }

  test("轮首切点跨过一条入队事件：它不写回", () => {
    const cut = cutOf(logWithInbox(), 6);

    // 前一轮的 turn/end 在 3，切点是 4；区间 [4, 6) 里只有那条入队事件。
    expect(cut.atSeq).toBe(4);
    expect(cut.suffix).toEqual([]);
  });
});

// 真机形状的首轮：`request/header` 落在**用户消息之后**（上游准入之后才组装并记快照），
// 所以它不在重放区间 `[atSeq, target)` 里——首轮撤回切到 0 时整段日志会一份 header 都不剩。
function firstTurnLog(): SessionEvent[] {
  return [
    eventOf("turn/start", 0, { turn: 1 }),
    eventOf("step/start", 1, { turn: 1, step: 1 }),
    storedEventOf({
      type: "system/message",
      seq: 2,
      time: 2,
      data: {
        turn: 1,
        step: 1,
        message: { role: "system", content: [{ type: "text", text: "sys" }] },
      },
    }),
    userMessage(3, "f-q1", "turn 1 input"),
    headerEvent(4, { provider: "mock", model: "mock-1", reason: "resume" }),
    assistantMessage(5, 1, 1, "f-q1-a", "answer"),
    eventOf("step/end", 6, { turn: 1, step: 1 }),
    eventOf("turn/end", 7, { turn: 1, reason: { kind: "completed" } }),
  ];
}

describe("cutOf：配置不随轮丢", () => {
  // 首轮撤回把唯一一份 `request/header` 删掉之后，上游 agent-loop 的**活实例**仍按 `requestHeaderLogged`
  // 认为「本实例记过 header」，下一步就拿 `session.requestHeader()` 取配置：折出来是 undefined，
  // 在 `requestProposal` 里炸成 `Cannot read properties of undefined (reading 'adapterDefaults')`。
  // 重放那一轮失败，之后每一轮也失败（同一个实例的标记还是 true）。
  test("保留段与重放区间都没有 header：写回被撤那段的第一份（原 data，一个字不改）", () => {
    const cut = cutOf(firstTurnLog(), 3);

    expect(cut.atSeq).toBe(0);
    expect(cut.suffix.map((event) => event.type)).toEqual(["system/message", "request/header"]);
    expect(cut.suffix[1], "配置照原样写回（路由与追加原因都不改）").toEqual({
      type: "request/header",
      data: headerEvent(4, { provider: "mock", model: "mock-1", reason: "resume" }).data,
    });
  });

  test("保留段里已经有一份 header：不重复写回（轮内第二条只补闭合）", () => {
    const events: SessionEvent[] = [
      eventOf("turn/start", 0, { turn: 1 }),
      eventOf("step/start", 1, { turn: 1, step: 1 }),
      headerEvent(2),
      userMessage(3, "g-q1", "turn 1 input"),
      assistantMessage(4, 1, 1, "g-q1-a", "answer"),
      eventOf("step/end", 5, { turn: 1, step: 1 }),
      eventOf("turn/end", 6, { turn: 1, reason: { kind: "completed" } }),
      eventOf("turn/start", 7, { turn: 2 }),
      eventOf("step/start", 8, { turn: 2, step: 1 }),
      userMessage(9, "g-q2", "turn 2 input"),
      userMessage(10, "g-q2b", "turn 2 second input"),
    ];
    const cut = cutOf(events, 10);

    // 配平把本轮那个悬空的 `step/start`（seq 8）丢掉，切点是 8：header（seq 2）在保留前缀里。
    expect(cut.atSeq).toBe(8);
    expect(cut.suffix).toEqual([
      { type: "turn/end", data: { turn: 2, reason: { kind: "interrupted" } } },
    ]);
  });

  test("日志里一份 header 都没有：无从写回，其余照旧", () => {
    const events = firstTurnLog().filter((event) => event.type !== "request/header");
    const cut = cutOf(events, 3);

    expect(cut.atSeq).toBe(0);
    expect(cut.suffix.map((event) => event.type)).toEqual(["system/message"]);
  });

  test("被撤那段里有多份 header：取第一份（被撤那一轮开始时用的配置，不是它后来换过的）", () => {
    const events: SessionEvent[] = [
      eventOf("turn/start", 0, { turn: 1 }),
      eventOf("step/start", 1, { turn: 1, step: 1 }),
      userMessage(2, "h-q1", "turn 1 input"),
      headerEvent(3, { provider: "mock", model: "first" }),
      assistantMessage(4, 1, 1, "h-q1-a", "answer"),
      headerEvent(5, { provider: "mock", model: "second", reason: "change" }),
      eventOf("step/end", 6, { turn: 1, step: 1 }),
      eventOf("turn/end", 7, { turn: 1, reason: { kind: "completed" } }),
    ];

    const cut = cutOf(events, 2);

    expect(cut.atSeq).toBe(0);
    expect(cut.suffix.map((event) => event.type)).toEqual(["request/header"]);
    expect(cut.suffix[0]?.data).toEqual(headerEvent(3, { provider: "mock", model: "first" }).data);
  });
});
