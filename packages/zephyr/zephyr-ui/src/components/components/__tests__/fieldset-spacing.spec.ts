// 字段组的间距契约（node 环境，读样式源）：题头 → 控件的纵向间距**由 `Fieldset` 的 `gap` 一处统一给**，
// 控件自身不带纵向外边距 / 纵向内距——否则有选项的题（`ChoiceGroup`）会比无选项的自由输入题
//（`MultilineField`）多出一截间距（上游 `.options` 那对 `margin: 8px 0 0` / `padding: 4px 12px` 就是这个坑）。
// 几何本来只在浏览器里看；这条钉的是「间距只有一个家」。

import { readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** 取样式源里某条规则块的正文（`selector {` 到 `}`）。 */
async function ruleOf(file: string, selector: string): Promise<string> {
  const css = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`没有规则 ${selector}`);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

describe("题头 → 控件的间距只有一个家（Fieldset 的 gap）", () => {
  test("`Fieldset` 的 `.fieldset` 是一列且给了 `gap`（题头与控件之间的间距）", async () => {
    const rule = await ruleOf("Fieldset.module.css", ".fieldset");
    expect(rule).toContain("flex-direction: column;");
    expect(rule).toMatch(/\bgap: \d+px;/u);
  });

  test("`ChoiceGroup` 的 `.group` 不带外边距、也不留自己的纵向内距（间距不归控件自己）", async () => {
    const rule = await ruleOf("ChoiceGroup.module.css", ".group");
    // 逐边写法一律不许；两个方向都归零（题头 → 控件的间距只由 `Fieldset` 的 gap 给）。
    expect(rule).not.toMatch(/\bmargin-(?:top|bottom|left|right|inline|block)\b/u);
    expect(rule).toContain("margin: 0;");
    expect(rule).toContain("padding: 0;");
  });

  test("自由输入的 `MultilineField` 不带外边距（与选项组同一档：间距不归控件自己）", async () => {
    const rule = await ruleOf("MultilineField.module.css", ".multiline");
    expect(rule).not.toMatch(/\bmargin/u);
  });
});
