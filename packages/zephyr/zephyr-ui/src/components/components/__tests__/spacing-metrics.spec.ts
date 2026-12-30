// 版面的呼吸感度量（node 环境，读样式源）：把「题与题、题头与控件、选项行、展开区、分组头、页面内距」
// 的下限钉住——用户反馈「间距一致，但不要挤在一起」那一波调出来的度量，别再被改回挤成一团。
//
// 数值依据：上游 `ui-user-questions` 的 `QuestionComposer.module.css`（题头 eyebrow 5px / questionTitle→
// options 12px / option 行 40px + 8px 内距 / 自由输入块 8px 12px 内距 + 14px 24px 行高 / radius-lg）+
// 上游一级页面的页面内距（24–48px 量级，这里 28/32）+ 展开区长表单的呼吸感（题间 24）。
// 几何本来只在浏览器里看；这条钉的是「度量口径」的下限。

import { readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

const COMPONENTS = "..";
const LAYOUTS = "../../layouts";

/** 读一份样式源。 */
async function cssOf(relative: string): Promise<string> {
  return await readFile(new URL(relative, import.meta.url), "utf8");
}

/** 取样式源里某条规则块的正文（`selector {` 到 `}`）。 */
function ruleOf(css: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`没有规则 ${selector}`);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

/** 某条属性声明的值（`property` 必须是完整属性名：`gap` 不会命中 `row-gap`）。 */
function propOf(rule: string, property: string): string {
  const match = new RegExp(`(?:^|[\\s;])${property}:\\s*([^;]+);`, "u").exec(rule);
  if (match === null) throw new Error(`规则里没有 ${property}`);
  return match[1] ?? "";
}

/** 一段值里的 px 数值（按出现顺序）。 */
function pxOf(value: string): readonly number[] {
  return [...value.matchAll(/(-?\d+(?:\.\d+)?)px/gu)].map((match) => Number(match[1]));
}

/** 某个长度属性的第一个 px 值（拿不到就抛）。 */
function lengthOf(rule: string, property: string): number {
  const value = pxOf(propOf(rule, property))[0];
  if (value === undefined) throw new Error(`${property} 不是 px 值`);
  return value;
}

/** `padding` / `margin` 的 1–4 值展开成四边。 */
function boxOf(
  rule: string,
  property: string,
): {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
} {
  const values = pxOf(propOf(rule, property));
  const first = values[0];
  if (first === undefined) throw new Error(`${property} 不是 px 值`);
  if (values.length === 1) return { top: first, right: first, bottom: first, left: first };
  const second = values[1] ?? first;
  if (values.length === 2) return { top: first, right: second, bottom: first, left: second };
  const third = values[2] ?? first;
  if (values.length === 3) return { top: first, right: second, bottom: third, left: second };
  return { top: first, right: second, bottom: third, left: values[3] ?? second };
}

describe("版面的呼吸感度量（题头 / 控件 / 行 / 分组）", () => {
  test("题头与控件：小字 → 题目紧（4），题目 → 控件分开（12）", async () => {
    const css = await cssOf(`${COMPONENTS}/Fieldset.module.css`);
    expect(lengthOf(ruleOf(css, ".fieldset"), "gap")).toBeGreaterThanOrEqual(12);
    expect(lengthOf(ruleOf(css, ".legend"), "gap")).toBeGreaterThanOrEqual(4);
  });

  test("选项行：行高与内距按上游（≥40 / 纵向 ≥8），选项之间留缝（≥4）", async () => {
    const css = await cssOf(`${COMPONENTS}/ChoiceGroup.module.css`);
    expect(lengthOf(ruleOf(css, ".group"), "gap")).toBeGreaterThanOrEqual(4);
    const choice = ruleOf(css, ".choice");
    expect(lengthOf(choice, "min-height")).toBeGreaterThanOrEqual(40);
    const padding = boxOf(choice, "padding");
    expect(padding.top).toBeGreaterThanOrEqual(8);
    expect(padding.bottom).toBeGreaterThanOrEqual(8);
    expect(lengthOf(choice, "gap")).toBeGreaterThanOrEqual(8);
    expect(lengthOf(ruleOf(css, ".label"), "font-size")).toBeGreaterThanOrEqual(14);
  });

  test("自由输入：内距 8px 12px、14px / 24px 行高、最小 64px（上游 customBlock / fieldInput）", async () => {
    const css = await cssOf(`${COMPONENTS}/MultilineField.module.css`);
    const field = ruleOf(css, ".multiline");
    expect(lengthOf(field, "min-height")).toBeGreaterThanOrEqual(64);
    expect(boxOf(field, "padding").top).toBeGreaterThanOrEqual(8);
    expect(lengthOf(field, "font-size")).toBeGreaterThanOrEqual(14);
    expect(lengthOf(field, "line-height")).toBeGreaterThanOrEqual(24);
  });

  test("列表行：行头 12/16，展开区 12/24/20/38（左与行标题对齐），标题 14 摘要 13，标题与摘要紧（≤4）", async () => {
    const css = await cssOf(`${COMPONENTS}/ListRow.module.css`);
    const head = ruleOf(css, ".head");
    expect(boxOf(head, "padding").top).toBeGreaterThanOrEqual(12);
    expect(boxOf(head, "padding").left).toBeGreaterThanOrEqual(16);
    expect(lengthOf(head, "gap")).toBeGreaterThanOrEqual(12);
    const body = ruleOf(css, ".body");
    const bodyPadding = boxOf(body, "padding");
    expect(bodyPadding.top).toBeGreaterThanOrEqual(12);
    expect(bodyPadding.right).toBeGreaterThanOrEqual(24);
    expect(bodyPadding.bottom).toBeGreaterThanOrEqual(20);
    // 左 38 = 行头内距 16 + 行首槽 10 + 行内距 12：展开内容与行标题对齐。
    expect(bodyPadding.left).toBeGreaterThanOrEqual(38);
    expect(lengthOf(body, "gap")).toBeGreaterThanOrEqual(12);
    expect(lengthOf(ruleOf(css, ".title"), "font-size")).toBeGreaterThanOrEqual(14);
    expect(lengthOf(ruleOf(css, ".summary"), "font-size")).toBeGreaterThanOrEqual(13);
    expect(lengthOf(ruleOf(css, ".main"), "gap")).toBeLessThanOrEqual(4);
  });

  test("分组头：8/16 的内距与 12px 小标题（与行头同一个左内距）", async () => {
    const css = await cssOf(`${COMPONENTS}/ListGroup.module.css`);
    const head = ruleOf(css, ".head");
    expect(boxOf(head, "padding").top).toBeGreaterThanOrEqual(8);
    expect(boxOf(head, "padding").left).toBeGreaterThanOrEqual(16);
    expect(lengthOf(ruleOf(css, ".title"), "font-size")).toBeGreaterThanOrEqual(12);
  });

  test("布局原语：有 24px 的块间距档（题与题 / 页面块与块），页面内距 28/32（上游 24–48 量级）", async () => {
    const css = await cssOf(`${LAYOUTS}/layout.module.css`);
    expect(ruleOf(css, ".gap24")).toContain("gap: 24px;");
    const page = boxOf(ruleOf(css, ".padPage"), "padding");
    expect(page.top).toBeGreaterThanOrEqual(28);
    expect(page.left).toBeGreaterThanOrEqual(32);
  });
});
