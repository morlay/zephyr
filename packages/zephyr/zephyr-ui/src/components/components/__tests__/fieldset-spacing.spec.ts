// 字段组的间距契约（node 环境，读样式源）：题头 → 控件的纵向间距**由 `Fieldset` 的 `gap` 一处统一给**，
// 控件自身不带纵向外边距 / 纵向内距——否则有选项的题（`ChoiceGroup`）会比无选项的自由输入题
//（`MultilineField`）多出一截间距（上游 `.options` 那对 `margin: 8px 0 0` / `padding: 4px 12px` 就是这个坑）。
// 几何本来只在浏览器里看；这条钉的是「间距只有一个家」。

import { readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { resolvedStyleOf, styleBlockOf } from "./support/theme-source.ts";

/** 读一份样式源（`.css.ts` 的 `vars.*` 已解析成主题里的实际值）。 */
async function styleSourceOf(file: string): Promise<string> {
  return resolvedStyleOf(await readFile(new URL(`../${file}`, import.meta.url), "utf8"));
}

describe("题头 → 控件的间距只有一个家（Fieldset 的 gap）", () => {
  test("`Fieldset` 的 fieldsetStyle 是一列且给了 `gap`（题头与控件之间的间距）", async () => {
    const block = styleBlockOf(await styleSourceOf("Fieldset.css.ts"), "fieldsetStyle");
    expect(block).toContain('flexDirection: "column"');
    expect(block).toMatch(/\bgap: \d+px/u);
  });

  test("`ChoiceGroup` 的 `.group` 不带外边距、也不留自己的纵向内距（间距不归控件自己）", async () => {
    // 批 4c：ChoiceGroup 迁成 `ChoiceGroup.css.ts`（读 `choiceGroupStyle` 的块）。
    const block = styleBlockOf(await styleSourceOf("ChoiceGroup.css.ts"), "choiceGroupStyle");
    // 逐边写法一律不许；两个方向都归零（题头 → 控件的间距只由 `Fieldset` 的 gap 给）。
    expect(block).not.toMatch(/\bmargin(?:Top|Bottom|Inline|Block|Left|Right)/u);
    expect(block).toMatch(/\bmargin: 0\b/u);
    expect(block).toMatch(/\bpadding: 0\b/u);
  });

  test("自由输入的 `MultilineField` 不带外边距（与选项组同一档：间距不归控件自己）", async () => {
    const block = styleBlockOf(await styleSourceOf("MultilineField.css.ts"), "multilineFieldStyle");
    expect(block).not.toMatch(/\bmargin/u);
  });
});
