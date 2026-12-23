// 判据（票 21）：运行期注册面的两个类型缺口补上了——`RuntimeSlotEntry` 有 `label`（字符串或 thunk，
// `list` 位置的导航项读它）、`SlotEntryChildSpec` 有 `inline`（内联位置：占位内容直接铺在父的格子里）。
// 这两个成员上游的擦除面里本来就有，之前没投影到本层，业务注册时只能绕过类型。
import { expectTypeOf } from "vitest";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import type { RuntimeSlotEntry, SlotEntryChildSpec } from "../slot-registration.ts";

describe("运行期注册面的类型（位置名只有运行期才知道）", () => {
  test("`RuntimeSlotEntry` 有 `label`：字符串或 thunk", () => {
    const text: RuntimeSlotEntry = { name: "settings.section", id: "models", label: "模型" };
    const thunk: RuntimeSlotEntry = {
      name: "settings.section",
      id: "models",
      label: () => "模型",
    };
    expect(text.label).toBe("模型");
    expect(typeof thunk.label).toBe("function");
    expectTypeOf<RuntimeSlotEntry["label"]>().toEqualTypeOf<string | (() => string) | undefined>();
    // @ts-expect-error label 只能是字符串或 thunk
    const wrong: RuntimeSlotEntry = { name: "settings.section", label: 42 };
    void wrong;
  });

  test("`SlotEntryChildSpec` 有 `inline`：内联位置（`true` 生效；类型收 `boolean` 见注释）", () => {
    const child: SlotEntryChildSpec = { kind: "list", scope: "root", inline: true };
    expect(child.inline).toBe(true);
    expectTypeOf<SlotEntryChildSpec["inline"]>().toEqualTypeOf<boolean | undefined>();
    // 存进变量的对象字面量会把 `true` 拓宽成 `boolean`：收 `boolean` 才能赋进来。
    const widened = { kind: "list" as const, scope: "root" as const, inline: true };
    const fromVariable: SlotEntryChildSpec = widened;
    expect(fromVariable.inline).toBe(true);
  });

  test("两者能一起用在一条注册项里（子位置是内联的，条目带显示名）", () => {
    const entry: RuntimeSlotEntry = {
      name: "settings.section.icon",
      label: () => "图标",
      children: { "settings.section": { kind: "list", scope: "root", inline: true } },
    };
    expect(entry.children?.["settings.section"]?.inline).toBe(true);
  });
});
