// 单行输入框：视觉重写自上游 `ui-primitives` 的 `Input.module.css`（外壳 / 前置图标 / 原生 input 三件）。
// 三个 `style()` 常量（不是 recipe）：槽名是本包自己的（wrap / icon / input），没有 ui-sdk part state；
// 焦点在 `:focus-within`（外壳描边换 `border.accent` = 聚焦的 business 蓝，不是主色）、placeholder 与粗指针字号走
// 选择器与 `@media`。
// `data-slot` 属性照 ui-sdk 落（`Field.css.ts` 的 `:has([data-slot="input-group"])` 靠它）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 输入框外壳（32px 高、8px 横内距、0.5px 强描边、radius-md、控件底底；聚焦时描边换 `border.accent` 聚焦蓝）。 */
export const inputWrapStyle = style({
  display: "inline-flex",
  alignItems: "center",
  gap: vars.space["2"],
  height: "32px",
  paddingInline: vars.space["2"],
  border: `0.5px solid ${vars.color.semantic.border.strong}`,
  borderRadius: vars.radius.md,
  background: vars.color.semantic.background.surface,
  selectors: {
    "&:focus-within": { borderColor: vars.color.semantic.border.accent },
  },
});

/** 输入框外壳的「裸」档（`bare`）：不画描边 / 底色 / 内距，给「自己画框、把输入嵌进去」的容器用
 *  （`SearchBar` 的框就是那一格——两边都画壳会「框里套框」）。吃掉容器剩下的宽。 */
export const inputWrapBareStyle = style({
  display: "inline-flex",
  alignItems: "center",
  gap: vars.space["2"],
  flex: "1 1 auto",
  minWidth: 0,
  height: "32px",
  paddingInline: 0,
  border: 0,
  background: "transparent",
});

/** 前置图标（16px 方盒，三级字色）。 */
export const inputIconStyle = style({
  display: "inline-flex",
  width: "16px",
  height: "16px",
  alignItems: "center",
  justifyContent: "center",
  color: vars.color.semantic.content.tertiary,
});

/** 原生 input（无边框、透明底、14/24 主字色；粗指针设备升到 16px）。 */
export const inputStyle = style({
  flex: "1",
  minWidth: "0",
  border: "none",
  outline: "none",
  background: "transparent",
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  color: vars.color.semantic.content.primary,
  selectors: {
    "&::placeholder": { color: vars.color.semantic.content.tertiary },
  },
  "@media": {
    "(pointer: coarse)": { fontSize: vars.typography.fontSize.xl },
  },
});
