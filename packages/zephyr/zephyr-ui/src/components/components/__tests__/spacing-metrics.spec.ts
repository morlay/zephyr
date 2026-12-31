// 版面的呼吸感度量（node 环境，读样式源）：把「题与题、题头与控件、选项行、展开区、分组头、页面内距」
// 的下限钉住——用户反馈「间距一致，但不要挤在一起」那一波调出来的度量，别再被改回挤成一团。
//
// 数值依据：上游 `ui-user-questions` 的 `QuestionComposer.module.css`（题头 eyebrow 5px / questionTitle→
// options 12px / option 行 40px + 8px 内距 / 自由输入块 8px 12px 内距 + 14px 24px 行高 / radius-lg）+
// 上游一级页面的页面内距（24–48px 量级，这里 28/32）+ 展开区长表单的呼吸感（题间 24）。
// 几何本来只在浏览器里看；这条钉的是「度量口径」的下限。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { resolvedVanillaSource, styleBlockOf } from "./support/theme-source.ts";

const COMPONENTS = "..";
const LAYOUTS = "../../layouts";

/** 一段值里的 px 数值（按出现顺序）。 */
function pxOf(value: string): readonly number[] {
  return [...value.matchAll(/(-?\d+(?:\.\d+)?)px/gu)].map((match) => Number(match[1]));
}

/** `.css.ts` 里某条属性声明的原文（`property: value,` 与 `;` 结尾都认）。 */
function declOf(block: string, property: string): string {
  const match = new RegExp(`(?:^|[\\s;,])${property}:\\s*([^;,\\n]+)`, "u").exec(block);
  if (match === null) throw new Error(`块里没有 ${property}`);
  return match[1] ?? "";
}

/** `.css.ts` 里某条长度属性的第一个 px 值（拿不到就抛）。 */
function lengthOfDecl(block: string, property: string): number {
  const value = pxOf(declOf(block, property))[0];
  if (value === undefined) throw new Error(`${property} 不是 px 值`);
  return value;
}

describe("版面的呼吸感度量（题头 / 控件 / 行 / 分组）", () => {
  test("题头与控件：小字 → 题目紧（4），题目 → 控件分开（12）", async () => {
    const source = await resolvedVanillaSource(`${COMPONENTS}/Fieldset.css.ts`, import.meta.url);
    expect(lengthOfDecl(styleBlockOf(source, "fieldsetStyle"), "gap")).toBeGreaterThanOrEqual(12);
    expect(lengthOfDecl(styleBlockOf(source, "fieldsetLegendStyle"), "gap")).toBeGreaterThanOrEqual(
      4,
    );
  });

  test("选项行：行高与内距按上游（≥40 / 纵向 ≥8），选项之间留缝（≥4）", async () => {
    // 批 4c：ChoiceGroup 已迁成 `ChoiceGroup.css.ts`（`vars.*` 解析成实际 px 后量同一套下限）。
    const source = await resolvedVanillaSource(`${COMPONENTS}/ChoiceGroup.css.ts`, import.meta.url);
    expect(lengthOfDecl(styleBlockOf(source, "choiceGroupStyle"), "gap")).toBeGreaterThanOrEqual(4);
    const choice = styleBlockOf(source, "choiceGroupChoiceStyle");
    expect(lengthOfDecl(choice, "minHeight")).toBeGreaterThanOrEqual(40);
    expect(lengthOfDecl(choice, "paddingBlock")).toBeGreaterThanOrEqual(8);
    expect(lengthOfDecl(choice, "gap")).toBeGreaterThanOrEqual(8);
    expect(
      lengthOfDecl(styleBlockOf(source, "choiceGroupLabelStyle"), "fontSize"),
    ).toBeGreaterThanOrEqual(14);
  });

  test("自由输入：内距 8px 12px、14px / 24px 行高、最小 64px（上游 customBlock / fieldInput）", async () => {
    const source = await resolvedVanillaSource(
      `${COMPONENTS}/MultilineField.css.ts`,
      import.meta.url,
    );
    const field = styleBlockOf(source, "multilineFieldStyle");
    expect(lengthOfDecl(field, "minHeight")).toBeGreaterThanOrEqual(64);
    expect(pxOf(declOf(field, "padding"))[0]).toBeGreaterThanOrEqual(8);
    expect(lengthOfDecl(field, "fontSize")).toBeGreaterThanOrEqual(14);
    expect(lengthOfDecl(field, "lineHeight")).toBeGreaterThanOrEqual(24);
  });

  test("列表行：行头 12/16，展开区 12/24/20/38（左与行标题对齐），标题 14 摘要 13，标题与摘要紧（≤4）", async () => {
    // 批 4c：ListRow 已迁成 `ListRow.css.ts`（`vars.*` 解析成实际 px 后量同一套下限）。
    const source = await resolvedVanillaSource(`${COMPONENTS}/ListRow.css.ts`, import.meta.url);
    const head = styleBlockOf(source, "listRowHeadStyle");
    expect(lengthOfDecl(head, "paddingBlock")).toBeGreaterThanOrEqual(12);
    expect(lengthOfDecl(head, "paddingInline")).toBeGreaterThanOrEqual(16);
    expect(lengthOfDecl(head, "gap")).toBeGreaterThanOrEqual(12);
    const body = styleBlockOf(source, "listRowBodyStyle");
    expect(lengthOfDecl(body, "paddingBlockStart")).toBeGreaterThanOrEqual(12);
    expect(lengthOfDecl(body, "paddingInlineEnd")).toBeGreaterThanOrEqual(24);
    expect(lengthOfDecl(body, "paddingBlockEnd")).toBeGreaterThanOrEqual(20);
    // 左 38 = 行头内距 16 + 行首槽 10 + 行内距 12：展开内容与行标题对齐。
    expect(lengthOfDecl(body, "paddingInlineStart")).toBeGreaterThanOrEqual(38);
    expect(lengthOfDecl(body, "gap")).toBeGreaterThanOrEqual(12);
    expect(
      lengthOfDecl(styleBlockOf(source, "listRowTitleStyle"), "fontSize"),
    ).toBeGreaterThanOrEqual(14);
    expect(
      lengthOfDecl(styleBlockOf(source, "listRowSummaryStyle"), "fontSize"),
    ).toBeGreaterThanOrEqual(13);
    expect(lengthOfDecl(styleBlockOf(source, "listRowMainStyle"), "rowGap")).toBeLessThanOrEqual(4);
  });

  test("分组头：8/16 的内距与 12px 小标题（与行头同一个左内距）", async () => {
    // 批 4a：ListGroup 迁成 `ListGroup.css.ts`（`vars.*` 解析成实际 px 后量同一套下限）。
    const source = await resolvedVanillaSource(`${COMPONENTS}/ListGroup.css.ts`, import.meta.url);
    const head = styleBlockOf(source, "listGroupHeadStyle");
    expect(lengthOfDecl(head, "paddingBlock")).toBeGreaterThanOrEqual(8);
    expect(lengthOfDecl(head, "paddingInline")).toBeGreaterThanOrEqual(16);
    const title = styleBlockOf(source, "listGroupTitleStyle");
    expect(lengthOfDecl(title, "fontSize")).toBeGreaterThanOrEqual(12);
  });

  test("布局原语：有 24px 的块间距档（题与题 / 页面块与块），页面内距 28/32（上游 24–48 量级）", async () => {
    // 批 5：layout 迁成 `layout.css.ts`（`vars.*` 解析成实际 px 后量同一套下限）。
    const source = await resolvedVanillaSource(`${LAYOUTS}/layout.css.ts`, import.meta.url);
    expect(declOf(styleBlockOf(source, "gap24Style"), "gap").trim()).toBe("24px");
    const page = pxOf(declOf(styleBlockOf(source, "padPageStyle"), "padding"));
    expect(page[0]).toBeGreaterThanOrEqual(28);
    expect(page[1]).toBeGreaterThanOrEqual(32);
  });
});
