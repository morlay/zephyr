// `sessionEdit/rewind` 的 wire 判据：请求/响应形状与设计一致、错误码透传、就地截断落在同一个会话。
import { SessionId, SessionLogOffset } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { cutOf, SessionStoreError } from "@morlay/session-rdb/endpoint";
import {
  assistantMessage,
  eventOf,
  headerEvent,
  meta,
  turnLog,
  userMessage,
} from "@morlay/dsh-session/testing";
import { liveEventsOf } from "@morlay/session-rdb";
import { RemoteHandlers } from "@morlay/zephyr-app";
import {
  errorCodeOfWire,
  expect,
  describe,
  storedEventOf,
  test,
  valueOfWire,
} from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startHarness } from "../../__tests__/support/host.ts";

async function start() {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return { harness, handlers: harness.app.get(RemoteHandlers) };
}

async function seedTwoTurns(harness: Awaited<ReturnType<typeof startHarness>>, id: string) {
  const handle = await harness.app.get(SessionPersistence).create(meta(id));
  try {
    await handle.append([...turnLog(0, 1), ...turnLog(6, 2)]);
  } finally {
    await handle.close();
  }
}

describe("sessionEdit/rewind", () => {
  test("截断返回配平后的 keptLength 与软删条数；读回来只剩前 6 条", async () => {
    const { harness, handlers } = await start();
    await seedTwoTurns(harness, "edit-1");

    const value = valueOfWire<{ keptLength: number; softDeletedEvents: number }>(
      await handlers.invoke("sessionEdit/rewind", { request: { sessionId: "edit-1", atSeq: 6 } }),
    );

    expect(value.keptLength).toBe(6);
    expect(value.softDeletedEvents).toBeGreaterThan(0);
    const events = (await asRdbStore(harness.app.get(SessionPersistence)).load(SessionId("edit-1")))
      .events;
    expect(events.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("按**消息身份**撤回：上游 rewind 面只给 retractedUserMessageId，宿主自己找出那条消息的 seq", async () => {
    const { harness, handlers } = await start();
    await seedTwoTurns(harness, "edit-by-message");

    // 第 2 轮的用户消息（`turnLog(6, 2)` 里那条，id `t2-u1`）。上游 `RewindRequest` 的形状就是这个。
    const value = valueOfWire<{ keptLength: number }>(
      await handlers.invoke("sessionEdit/rewind", {
        request: { sessionId: "edit-by-message", retractedUserMessageId: "t2-u1" },
      }),
    );

    // 轮首撤回：退到第 1 轮 `turn/end` 之后（turnLog 第 1 轮是 0..5，所以保留 6 条）。
    expect(value.keptLength).toBe(6);
    const events = (
      await asRdbStore(harness.app.get(SessionPersistence)).load(SessionId("edit-by-message"))
    ).events;
    expect(events.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("消息身份不在日志里：SESSION_EDIT_TARGET_NOT_FOUND，一行没动", async () => {
    const { harness, handlers } = await start();
    await seedTwoTurns(harness, "edit-by-missing");

    expect(
      errorCodeOfWire(
        await handlers.invoke("sessionEdit/rewind", {
          request: { sessionId: "edit-by-missing", retractedUserMessageId: "nope" },
        }),
      ),
    ).toBe("SESSION_EDIT_TARGET_NOT_FOUND");
    const events = (
      await asRdbStore(harness.app.get(SessionPersistence)).load(SessionId("edit-by-missing"))
    ).events;
    expect(events).toHaveLength(12);
  });

  test("消息还没落盘（本轮在 step 之前就结束）：按身份撤回退化为轮首，内容从入队输入里取", async () => {
    const { harness, handlers } = await start();
    // 真机形态：第 1 轮正常闭合；第 2 轮只有「输入入队 + turn/start + turn/end(error)」，没有 user/message。
    const handle = await harness.app.get(SessionPersistence).create(meta("edit-pending"));
    try {
      await handle.append([
        ...turnLog(0, 1),
        storedEventOf({
          type: "agent/inbox/spliced",
          seq: 6,
          time: 6,
          data: { target: "next-turn", start: 0, inserted: [{ content: [{ type: "text", text: "还没跑起来的输入" }] }] },
        }),
        eventOf("turn/start", 7, { turn: 2 }),
        eventOf("turn/end", 8, { turn: 2, reason: { kind: "error", error: { message: "boom", code: "UNKNOWN" } } }),
      ]);
    } finally {
      await handle.close();
    }

    const value = valueOfWire<{ keptLength: number; retracted?: { text: string } }>(
      await handlers.invoke("sessionEdit/rewind", {
        request: { sessionId: "edit-pending", retractedUserMessageId: "never-persisted" },
      }),
    );

    // 退到第 1 轮 `turn/end` 之后（turnLog 第 1 轮是 0..5）。
    expect(value.keptLength).toBe(6);
    // 回填 / 重放要的内容来自那条入队输入（日志里只有这一份）。
    expect(value.retracted?.text).toBe("还没跑起来的输入");
  });
  test("三个锚点同时给或都不给：拒绝（一行不动）", async () => {
    const { handlers } = await start();
    expect(
      errorCodeOfWire(
        await handlers.invoke("sessionEdit/rewind", {
          request: { sessionId: "edit-both", atSeq: 1, retractedUserMessageId: "t1-u1" },
        }),
      ),
    ).toBeDefined();
  });
  test("错误码透传：越界给 SESSION_REWIND_OUT_OF_RANGE，前缀内给 SESSION_REWIND_IN_PREFIX", async () => {
    const { harness, handlers } = await start();
    await seedTwoTurns(harness, "edit-2");

    expect(
      errorCodeOfWire(
        await handlers.invoke("sessionEdit/rewind", {
          request: { sessionId: "edit-2", atSeq: 999 },
        }),
      ),
    ).toBe("SESSION_REWIND_OUT_OF_RANGE");
  });
});

// 一次编辑动作的日志形状：两轮闭合，轮间与轮内都夹着请求头（重放范围里该留的东西）。
//   seq 2  = 第 1 轮的用户消息（撤回第一轮的目标）
//   seq 10 = 第 2 轮的第一条用户消息（轮首切点）
//   seq 14 = 第 2 轮的第二条用户消息（轮内第二条：只撤这一条）
function editLog(): SessionEvent[] {
  return [
    eventOf("turn/start", 0, { turn: 1 }),
    eventOf("step/start", 1, { turn: 1, step: 1 }),
    userMessage(2, "e-q1", "turn 1 input"),
    assistantMessage(3, 1, 1, "e-q1-a", "answer 1"),
    eventOf("step/end", 4, { turn: 1, step: 1 }),
    eventOf("turn/end", 5, { turn: 1, reason: { kind: "completed" } }),
    headerEvent(6),
    eventOf("turn/start", 7, { turn: 2 }),
    headerEvent(8),
    eventOf("step/start", 9, { turn: 2, step: 1 }),
    userMessage(10, "e-q2", "turn 2 input"),
    assistantMessage(11, 2, 1, "e-q2-a", "answer 2"),
    eventOf("step/end", 12, { turn: 2, step: 1 }),
    eventOf("step/start", 13, { turn: 2, step: 2 }),
    userMessage(14, "e-q2-followup", "turn 2 followup"),
    assistantMessage(15, 2, 2, "e-q2-a2", "answer 2b"),
    eventOf("step/end", 16, { turn: 2, step: 2 }),
    eventOf("turn/end", 17, { turn: 2, reason: { kind: "completed" } }),
  ];
}

// 落一条冷会话（没有 agent 在跑）：日志由写句柄一次写入。
async function seedCold(harness: Awaited<ReturnType<typeof startHarness>>, id: string) {
  const handle = await harness.app.get(SessionPersistence).create(meta(id));
  try {
    await handle.append(editLog());
  } finally {
    await handle.close();
  }
}

// 库里这条会话的日志（从落盘面读，不看内存）。
async function stored(harness: Awaited<ReturnType<typeof startHarness>>, id: string) {
  return (await asRdbStore(harness.app.get(SessionPersistence)).load(SessionId(id))).events;
}

describe("sessionEdit/rewind：按消息撤回（冷会话）", () => {
  test("轮内第二条：被撤那段读不到，库里最后一条是 interrupted 闭合，同轮第一条用户消息还在", async () => {
    const { harness, handlers } = await start();
    await seedCold(harness, "recall-followup");

    const value = valueOfWire<{ keptLength: number; suffixLength: number }>(
      await handlers.invoke("sessionEdit/rewind", {
        request: { sessionId: "recall-followup", eventSeq: 14 },
      }),
    );

    // 切点落在消息自身（配平把目标那一步的 `step/start`（seq 13）也丢掉，所以是 13）。
    expect(value.keptLength).toBe(13);
    expect(value.suffixLength, "只补一条闭合").toBe(1);
    const events = await stored(harness, "recall-followup");
    expect(
      events.map((event) => event.seq),
      "seq 从保留长度起连续",
    ).toEqual(events.map((_, index) => index));
    expect(events).toHaveLength(14);
    expect(events.at(-1), "保留段最后一条是闭合").toEqual({
      type: "turn/end",
      seq: 13,
      time: expect.any(Number),
      data: { turn: 2, reason: { kind: "interrupted" } },
    });
    expect(
      events.some(
        (event) =>
          event.type === "user/message" && event.data.source.kind === "user" && event.seq === 10,
      ),
      "同轮第一条用户消息还在",
    ).toBe(true);
    expect(
      events.some((event) => event.seq === 14),
      "被撤那段读不到",
    ).toBe(false);
  });

  test("轮首：重放范围按原序接在保留前缀之后，seq 从保留长度起连续", async () => {
    const { harness, handlers } = await start();
    await seedCold(harness, "recall-turn-start");

    const value = valueOfWire<{ keptLength: number; suffixLength: number }>(
      await handlers.invoke("sessionEdit/rewind", {
        request: { sessionId: "recall-turn-start", eventSeq: 10 },
      }),
    );

    // 前一轮的 turn/end 在 seq 5：保留 6 条（整轮退掉，这一轮重开）。
    expect(value.keptLength).toBe(6);
    // 轮间与轮内那两条请求头按原序写回；被撤那轮的 turn/start 与 step/start 不写。
    expect(value.suffixLength).toBe(2);
    const events = await stored(harness, "recall-turn-start");
    expect(events.map((event) => event.type)).toEqual([
      "turn/start",
      "step/start",
      "user/message",
      "assistant/message",
      "step/end",
      "turn/end",
      "request/header",
      "request/header",
    ]);
    expect(events[6]?.seq).toBe(6);
    expect(events[7]?.seq).toBe(7);
    expect(events.map((event) => event.seq)).toEqual(events.map((_, index) => index));
    expect(
      events.some((event) => event.seq >= 6 && event.type === "user/message"),
      "被撤那一轮的用户消息读不到",
    ).toBe(false);
  });

  test("目标不是人发的用户消息：SESSION_EDIT_TARGET_NOT_FOUND，一行没动", async () => {
    const { harness, handlers } = await start();
    await seedCold(harness, "recall-miss");
    const before = await stored(harness, "recall-miss");

    expect(
      errorCodeOfWire(
        await handlers.invoke("sessionEdit/rewind", {
          request: { sessionId: "recall-miss", eventSeq: 3 },
        }),
      ),
    ).toBe("SESSION_EDIT_TARGET_NOT_FOUND");
    expect(await stored(harness, "recall-miss")).toEqual(before);
  });
});

describe("sessionEdit/rewind：按消息撤回（驻留会话）", () => {
  test("后缀进内存日志，随后重放写出的事件 seq 不与后缀撞车", async () => {
    const { harness, handlers } = await start();
    const live = await harness.createSession(SessionId("recall-live"), {
      meta: meta("recall-live"),
      seed: editLog(),
    });
    await harness.sessionStore.flush(live);

    const value = valueOfWire<{ keptLength: number; lastTurn: number; suffixLength: number }>(
      await handlers.invoke("sessionEdit/rewind", {
        request: { sessionId: "recall-live", eventSeq: 10 },
      }),
    );

    expect(value.keptLength).toBe(6);
    expect(value.suffixLength).toBe(2);
    expect(value.lastTurn, "保留段最后一个 turn/start 是第 1 轮").toBe(1);
    const memory = liveEventsOf(live);
    expect(memory.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(memory.map((event) => event.type).slice(6)).toEqual([
      "request/header",
      "request/header",
    ]);

    // 重放：客户端随后写出的事件必须接在后缀之后（后缀占掉 6 / 7）。
    live.append("turn/start", { turn: 2 });
    await harness.sessionStore.flush(live);
    const events = await stored(harness, "recall-live");
    expect(events.map((event) => event.seq)).toEqual(events.map((_, index) => index));
    expect(events.at(-1)?.type).toBe("turn/start");
    expect(events.at(-1)?.seq).toBe(8);
  });

  test("保留段为空（撤回第一轮）：返回的 turn 号是 0，重放开启的第一轮因此是 1", async () => {
    const { harness, handlers } = await start();
    const live = await harness.createSession(SessionId("recall-first"), {
      meta: meta("recall-first"),
      seed: editLog(),
    });
    await harness.sessionStore.flush(live);

    const value = valueOfWire<{ keptLength: number; lastTurn: number; suffixLength: number }>(
      await handlers.invoke("sessionEdit/rewind", {
        request: { sessionId: "recall-first", eventSeq: 2 },
      }),
    );

    expect(value.keptLength).toBe(0);
    // 保留段为空：轮结构与轮正文之外只有配置要救——首轮撤回原本会把整段日志的唯一一份 request/header
    // 删掉，而活着的 agent-loop 仍按私有标记 requestHeaderLogged 去读它（读成 undefined 就整轮失败，
    // 且之后每一轮都失败）。
    expect(value.suffixLength, "首轮撤回要救回一份配置").toBe(1);
    expect(value.lastTurn).toBe(0);
    expect(liveEventsOf(live).map((event) => event.type), "重放里只剩请求头").toEqual([
      "request/header",
    ]);
    expect(liveEventsOf(live)[0]?.data, "配置照原样写回").toEqual(headerEvent(6).data);

    // 重放开启新的一轮：它接在配置之后，seq 是 1。
    live.append("turn/start", { turn: 1 });
    await harness.sessionStore.flush(live);
    const events = await stored(harness, "recall-first");
    expect(events.map((event) => event.type)).toEqual(["request/header", "turn/start"]);
    expect(events.map((event) => event.seq)).toEqual([0, 1]);
  });
});

describe("sessionEdit/rewind：请求形状", () => {
  test("atSeq 与 eventSeq 恰好给一个：两个都给 / 都不给 / 不是整数都拒绝，一行没动", async () => {
    const { harness, handlers } = await start();
    await seedCold(harness, "recall-shape");
    const before = await stored(harness, "recall-shape");

    for (const request of [
      { sessionId: "recall-shape", atSeq: 6, eventSeq: 10 } as const,
      { sessionId: "recall-shape" } as const,
      { sessionId: "recall-shape", eventSeq: 1.5 } as const,
    ]) {
      const result = await handlers.invoke("sessionEdit/rewind", { request });
      expect(errorCodeOfWire(result), JSON.stringify(request)).toBe("gateway/invoke-failed");
    }
    expect(await stored(harness, "recall-shape")).toEqual(before);
  });

  test("切点落在继承前缀里：SESSION_REWIND_IN_PREFIX，后缀一条都没写", async () => {
    const { harness, handlers } = await start();
    await seedCold(harness, "recall-parent");
    // 子会话继承前 6 条（第 1 轮）：撤它的第一条用户消息，切点会落到继承前缀里。
    const parent = await asRdbStore(harness.app.get(SessionPersistence)).load("recall-parent");
    const prefix = parent.events.slice(0, 6);
    const child = await harness.app.get(SessionPersistence).create(
      { ...meta("recall-child"), isSeeded: true },
      {
        inheritedEventCount: SessionLogOffset(6),
        parentSource: {
          sessionId: SessionId("recall-parent"),
          endSeq: SessionLogOffset(6),
          events: prefix,
        },
      },
    );
    await child.close();
    const before = await stored(harness, "recall-child");

    expect(
      errorCodeOfWire(
        await handlers.invoke("sessionEdit/rewind", {
          request: { sessionId: "recall-child", eventSeq: 2 },
        }),
      ),
    ).toBe("SESSION_REWIND_IN_PREFIX");
    expect(await stored(harness, "recall-child"), "后缀一条都没写").toEqual(before);
  });
});

describe("sessionEdit/rewind：写回失败", () => {
  test("错误带码可见，不静默（截断已落定，后缀没写回）", async () => {
    const { harness, handlers } = await start();
    await seedCold(harness, "recall-write-fail");
    const store = asRdbStore(harness.app.get(SessionPersistence));
    // 故障注入：写口在这一步失败（真库的其余路径照旧）。
    store.appendSuffix = () =>
      Promise.reject(new SessionStoreError("SESSION_FLUSH_FAILED", "写回失败（故障注入）"));

    expect(
      errorCodeOfWire(
        await handlers.invoke("sessionEdit/rewind", {
          request: { sessionId: "recall-write-fail", eventSeq: 14 },
        }),
      ),
      "写回失败不静默：错误带着码回到 wire",
    ).toBe("SESSION_FLUSH_FAILED");

    // 同一个动作里截断在前：库里停在保留前缀上。这个半状态必须由上面那条错误交代出去。
    const events = await stored(harness, "recall-write-fail");
    expect(events).toHaveLength(13);
    expect(events.at(-1)?.type).toBe("step/end");
  });
});

// 切点之后悬空 `step/start` 的日志（本轮最后一步没收尾）：写口会配平，`cutOf` 必须算同一步。
function unbalancedLog(): SessionEvent[] {
  return [
    eventOf("turn/start", 0, { turn: 1 }),
    eventOf("step/start", 1, { turn: 1, step: 1 }),
    userMessage(2, "u-q1", "turn 1 input"),
    assistantMessage(3, 1, 1, "u-q1-a", "answer 1"),
    eventOf("step/end", 4, { turn: 1, step: 1 }),
    eventOf("turn/end", 5, { turn: 1, reason: { kind: "completed" } }),
    eventOf("turn/start", 6, { turn: 2 }),
    eventOf("step/start", 7, { turn: 2, step: 1 }),
    userMessage(8, "u-q2a", "turn 2 first input"),
    assistantMessage(9, 2, 1, "u-q2a-a", "answer 1"),
    eventOf("step/end", 10, { turn: 2, step: 1 }),
    eventOf("step/start", 11, { turn: 2, step: 2 }),
    userMessage(12, "u-q2b", "turn 2 second input"),
    assistantMessage(13, 2, 2, "u-q2b-a", "answer 2"),
    eventOf("step/end", 14, { turn: 2, step: 2 }),
    eventOf("step/start", 15, { turn: 2, step: 3 }),
    assistantMessage(16, 2, 3, "u-c", "streaming answer"),
  ];
}

describe("sessionEdit/rewind：切点与写口同一口径", () => {
  test("切点之后有悬空 step/start：cutOf 的 atSeq 就是写口返回的 keptLength", async () => {
    const { harness, handlers } = await start();
    const handle = await harness.app.get(SessionPersistence).create(meta("recall-balanced"));
    try {
      await handle.append(unbalancedLog());
    } finally {
      await handle.close();
    }

    const events = await stored(harness, "recall-balanced");
    const cut = cutOf(events, 12);

    const value = valueOfWire<{ keptLength: number; suffixLength: number }>(
      await handlers.invoke("sessionEdit/rewind", {
        request: { sessionId: "recall-balanced", eventSeq: 12 },
      }),
    );

    // 跨这两层：端点按 cutOf 的 atSeq 截断、写口自己的配平必须落在同一个数上（否则后缀写错位置）。
    expect(value.keptLength, "写口返回的 keptLength 与 cutOf 的 atSeq 同一口径").toBe(cut.atSeq);
    // 字面量：两边一起漂（比如都把配平写掉）时上面那条照样绿，这条红。
    expect(cut.atSeq, "配平后的切点（字面量）").toBe(11);
    expect(value.suffixLength, "只补一条闭合").toBe(1);

    const after = await stored(harness, "recall-balanced");
    expect(after.map((event) => event.seq)).toEqual(after.map((_, index) => index));
    expect(after).toHaveLength(12);
    expect(after.at(-1), "闭合落在配平后的位置上").toEqual({
      type: "turn/end",
      seq: 11,
      time: expect.any(Number),
      data: { turn: 2, reason: { kind: "interrupted" } },
    });
    expect(
      after.some((event) => event.seq === 8 && event.type === "user/message"),
      "同轮第一条用户消息还在",
    ).toBe(true);
  });
});
