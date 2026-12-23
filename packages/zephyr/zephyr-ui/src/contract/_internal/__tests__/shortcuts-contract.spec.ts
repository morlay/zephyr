// 判据（票 39 追加）：业务域注册 `settings.open` 这类命令时不必依赖上游 shortcuts 包——
// `@morlay/zephyr-ui/contract` 给无品牌的铸造口 `ShortcutCommandIdOf` 与 `ShortcutCommand` /
// `ShortcutCommandId` 两个类型的出口。
import { expectTypeOf } from "vitest";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ShortcutCommandIdOf, type ShortcutCommand, type ShortcutCommandId } from "../../index.ts";

describe("无品牌的命令 id 铸造口 `ShortcutCommandIdOf`", () => {
  test("非空字符串铸成 `ShortcutCommandId`（运行期同一个字符串），空串抛", () => {
    const id = ShortcutCommandIdOf("settings.open");
    expect(id).toBe("settings.open");
    expectTypeOf(id).toEqualTypeOf<ShortcutCommandId>();
    expect(() => ShortcutCommandIdOf(""), "空串不能当命令 id").toThrow();
    // 注册面（`ShortcutsClient.register` 命令对象）的 `id` 就是这个类型。
    expectTypeOf<ShortcutCommand["id"]>().toEqualTypeOf<ShortcutCommandId>();
  });
});
