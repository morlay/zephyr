// 空态：居中一列，上下留白（与布局原语的阻塞提示同一档内距）。
// 纯静态（文案与动作都由调用方给，没有状态）：四个 `style()` 常量。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 空态的外框（居中一列，20/16 内距，4px 缝）。 */
export const emptyStateStyle = style({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: vars.space["1"],
  padding: `${vars.space["5"]} ${vars.space["4"]}`,
  textAlign: "center",
});

/** 主文案（13/20 二级字色）。 */
export const emptyStateTitleStyle = style({
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  color: vars.color.semantic.content.secondary,
});

/** 说明（12/18 三级字色）。 */
export const emptyStateDescriptionStyle = style({
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
  color: vars.color.semantic.content.tertiary,
});

/** 动作区（行内对齐，上留 4px）。 */
export const emptyStateActionStyle = style({
  display: "inline-flex",
  alignItems: "center",
  marginTop: vars.space["1"],
});
