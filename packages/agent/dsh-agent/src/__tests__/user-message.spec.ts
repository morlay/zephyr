// 能力层的 `createUserMessage` 出口：`source` 收本仓自己声明的 kind（不走上游 `MessageSourceMap`）。
//
// 两条判据：本仓的 source 形状造得出冻结的 user 消息、且与上游同形（role / content / source 原样）；
// 绕过类型（source 没有字符串 `kind`）的调用被那条形状守卫挡住（`TypeError`）。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { createUserMessage } from "@morlay/dsh-agent";
import type { UserMessageSource } from "@morlay/dsh-agent/contract";

/** 扩展层自己声明的 source 形状（不在上游 `MessageSourceMap` 里）。 */
interface SuspendSource {
  readonly kind: "agent-suspend";
  readonly id: string;
}

describe("createUserMessage 收本仓的 source kind", () => {
  test("自定义 kind 的 source 造出冻结的 user 消息（role / content / source 原样）", () => {
    const source: SuspendSource = { kind: "agent-suspend", id: "s-1" };
    const message = createUserMessage({ content: [{ type: "text", text: "继续" }], source });
    expect(message.role).toBe("user");
    expect(message.content).toEqual([{ type: "text", text: "继续" }]);
    expect(message.source).toEqual(source);
    expect(typeof message.id).toBe("string");
    expect(Object.isFrozen(message)).toBe(true);
  });

  test('上游 `MessageSource`（`kind: "user"`）照旧收', () => {
    const source: UserMessageSource = { kind: "user" };
    const message = createUserMessage({ content: [], source });
    expect(message.source).toEqual({ kind: "user" });
  });

  test("source 缺字符串 kind 时抛 `TypeError`（绕过类型的调用走不到业务层）", () => {
    expect(() =>
      Reflect.apply(createUserMessage, undefined, [{ content: [], source: { kind: 1 } }]),
    ).toThrow(TypeError);
  });
});
