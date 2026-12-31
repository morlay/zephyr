// 日期输入：上游 `ui-primitives` 没有同名片，视觉自写（原 `DateInput.module.css`）—— 与同包 `TimeInput.css.ts` 同一档：
// 外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px `border.strong` 描边、`radius.md`、`background.surface`
// 底、14/24 主字色），聚焦时描边换 `border.accent`；分段（年 / 月 / 日）无边框、居中、等宽数字；段间文字（分隔符）
// 三级字色。禁用与无效档挂 ui-sdk 落的 `data-disabled` / `data-invalid`（selectors 指向本类）。
//
// 分段与段间文字是 ui-sdk 渲染的后代元素，禁用时的字色覆盖走 `globalStyle`（VE 的 selectors 只允许指向本类）。
// ui-sdk `date-input` 没有可挂类名的 part slots 与 part state 表（d.ts 里没有 `*State`），所以这一份是纯 `style()`
// 常量 + 属性选择器（状态全挂 ui-sdk 落的 data-* 属性）。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 外壳（上游 `.root`）：分段行 + 输入外壳的描边 / 底色 / 字档；聚焦 / 禁用 / 无效都是属性选择器。 */
export const dateInputStyle = style({
  display: "inline-flex",
  alignItems: "center",
  // 1px 段缝小于 our 最小刻度，用列缝的布局尺寸摆出来。
  columnGap: "1px",
  height: "32px",
  minWidth: 0,
  paddingBlock: 0,
  paddingInline: vars.space["2"],
  boxSizing: "border-box",
  border: `0.5px solid ${vars.color.semantic.border.strong}`,
  borderRadius: vars.radius.md,
  background: vars.color.semantic.background.surface,
  color: vars.color.semantic.content.primary,
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  selectors: {
    "&:focus-within": { borderColor: vars.color.semantic.border.accent },
    "&[data-disabled]": { cursor: "not-allowed" },
    "&[data-invalid]": { borderColor: vars.color.semantic.border.danger },
  },
});

/** 可编辑的分段（上游 `.segment`）：无边框、居中、等宽数字（空段显示 ui-sdk 写的占位 `––` / `––––`）。 */
export const dateInputSegmentStyle = style({
  width: "2.2em",
  padding: 0,
  border: "none",
  outline: "none",
  background: "transparent",
  fontFamily: "inherit",
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  fontVariantNumeric: "tabular-nums",
  textAlign: "center",
  color: "inherit",
  selectors: {
    "&::placeholder": { color: vars.color.semantic.content.tertiary },
    // 聚焦的那一段：描边归整个外壳（focus-within），段内只给底下一道聚焦蓝短线（`border.accent`）做定位。
    "&:focus": { borderBlockEnd: `1px solid ${vars.color.semantic.border.accent}` },
    // 年份段比月 / 日宽。
    '&[data-type="year"]': { width: "3.4em" },
  },
});

/** 段间文字（分隔符，上游 `.literal`）：不可聚焦、三级字色。 */
export const dateInputLiteralStyle = style({
  color: vars.color.semantic.content.tertiary,
  userSelect: "none",
});

// 禁用时分段与段间文字一起降到三级字色（后代选择器走 globalStyle）。
globalStyle(
  `${dateInputStyle}[data-disabled] ${dateInputSegmentStyle}, ${dateInputStyle}[data-disabled] ${dateInputLiteralStyle}`,
  { color: vars.color.semantic.content.tertiary },
);
