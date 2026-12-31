// 示例卡片的版式（`__examples__` 内部用）：状态单元、卡片里的块与页面容器缩略框。
// 组件视觉一律吃组件自己的样式与 our 主题 token，这里只管把状态矩阵排开。
import { style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme";

/** 一件组件的状态矩阵（纵向排，8px 缝）。 */
export const cellsStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["2"],
});

/** 一格状态（状态下的样子 + 状态名，4px 缝）。 */
export const cellStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
});

/** 一格里的控件排（换行、居中，8px 缝）。 */
export const cellBodyStyle = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: vars.space["2"],
  minHeight: 28,
});

/** 状态名（11/16 三级字色）。 */
export const cellLabelStyle = style({
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  color: vars.color.semantic.content.tertiary,
});

/** 撑满卡片宽度（表单控件那一列）。 */
export const blockStyle = style({ width: "100%" });

/** 截断演示的定宽（120px）。 */
export const truncateStyle = style({ maxWidth: 120 });

/** 页面容器缩略框（320px 高、1px 描边、radius.md）。 */
export const pageFrameStyle = style({
  width: "100%",
  height: 320,
  overflow: "hidden",
  border: `1px solid ${vars.color.semantic.border.subtle}`,
  borderRadius: vars.radius.md,
});
