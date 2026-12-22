// 能力层的 `createAssistantMessage` 出口：与上游同名同形——`source` 由函数填 `kind: "model"`，
// 入参的 `source` 是 `Omit<ModelMessageSource, "kind">`（`provider` / `model` / 可选 `replayState` 原样透传）。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { createAssistantMessage } from "@morlay/dsh-agent";
import type { AssistantMessage } from "@morlay/dsh-agent/contract";

describe("createAssistantMessage 与上游同名同形", () => {
  test("造出冻结的 assistant 消息：role 与 source.kind 由函数填，provider / model 原样", () => {
    const message: AssistantMessage = createAssistantMessage({
      content: [{ type: "text", text: "好" }],
      source: { provider: "deepseek-official", model: "deepseek-flash" },
    });
    expect(message.role).toBe("assistant");
    expect(message.content).toEqual([{ type: "text", text: "好" }]);
    expect(message.source).toEqual({
      kind: "model",
      provider: "deepseek-official",
      model: "deepseek-flash",
    });
    expect(typeof message.id).toBe("string");
    expect(Object.isFrozen(message)).toBe(true);
  });

  test("`replayState` 透传；`source` 带 `kind` 是类型错（形状对齐上游）", () => {
    const message = createAssistantMessage({
      content: [],
      source: { provider: "p", model: "m", replayState: { cursor: 3 } },
    });
    expect(message.source).toEqual({
      kind: "model",
      provider: "p",
      model: "m",
      replayState: { cursor: 3 },
    });
    type Input = Parameters<typeof createAssistantMessage>[0];
    // @ts-expect-error -- 入参的 `source` 是 `Omit<ModelMessageSource, "kind">`：`kind` 由函数自己填
    const withKind: Input = { content: [], source: { kind: "model", provider: "p", model: "m" } };
    void withKind;
  });
});
