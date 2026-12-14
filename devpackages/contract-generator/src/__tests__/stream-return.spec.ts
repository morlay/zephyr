// 钉**端点面流式返回的分流判据**：纯下行 → `AsyncIterable`，要 `send` → 保留 `RemoteStreamHandle`。
//
// 为什么不是「照抄产物」：`RemoteStreamHandle<Out, never>` 的 `send` 是 `(item: never) => void`，
// **在纯下行流上不可调用**——照抄就是把实现逼去实现一个不可调用的方法（写空方法糊弄自己）。
// 而本仓所有 `override` 实现返回的都是 `AsyncIterable` ⇒ 照抄会让**每一个**流式端点都 TS2416。
//
// 边界（别一刀切）：`terminal/attach` 的 `Out` 内层是 `RemoteStream<TerminalFrame, TerminalInput>`，
// `send` 是真需求，必须保留句柄。
import { describe, expect, test } from "vitest";
import { streamReturnOf } from "../render.ts";

describe("端点面流式返回：`RemoteStreamHandle<Out, never>` 分流", () => {
  test("纯下行（`In = never`、`Out` 不含 `RemoteStream`）→ `AsyncIterable<Out>`", () => {
    // 实测形态：`userQuestions/attachWait` / `job/follow` / `workspace-files/changes` / `session/follow`。
    expect(streamReturnOf("RemoteStreamHandle<JobFollowFrame, never>")).toBe(
      "AsyncIterable<JobFollowFrame>",
    );
    expect(streamReturnOf("RemoteStreamHandle<{ remainingMs: number }, never>")).toBe(
      "AsyncIterable<{ remainingMs: number }>",
    );
  });

  test("`Out` 内层是 `RemoteStream<…>` → **保留**句柄（`terminal/attach` 要 `send`）", () => {
    const signature = "RemoteStreamHandle<RemoteStream<TerminalFrame, TerminalInput>, never>";
    expect(streamReturnOf(signature)).toBe(signature);
  });

  test("`In ≠ never` → 保留句柄（双向流）", () => {
    const signature = "RemoteStreamHandle<TerminalFrame, TerminalInput>";
    expect(streamReturnOf(signature)).toBe(signature);
  });

  test("非流式返回（`Promise` / `AsyncIterable` 原文）→ 原样不动", () => {
    expect(streamReturnOf("Promise<void>")).toBe("Promise<void>");
    expect(streamReturnOf("AsyncIterable<SessionFollowFrame>")).toBe(
      "AsyncIterable<SessionFollowFrame>",
    );
  });
});
