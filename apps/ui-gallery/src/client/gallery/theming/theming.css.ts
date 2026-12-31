// theming 侧边栏的版式：固定在右侧、可折叠；token 每行一对 light / dark 输入。
// 颜色 / 描边 / 底色一律走 our 主题 token（`vars.color.semantic.*` / `vars.radius.*` / `vars.shadow.*`）。
import { style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme";

/** 侧栏本体：固定在右上、可滚动，380px 宽。 */
export const sidebarStyle = style({
  position: "fixed",
  top: 64,
  right: 16,
  // 覆盖层档（浮在页面内容之上、弹层与提示之下）。
  zIndex: vars.zIndex.sticky,
  display: "flex",
  flexDirection: "column",
  gap: vars.space["3"],
  width: 380,
  maxHeight: "calc(100vh - 96px)",
  overflow: "auto",
  boxSizing: "border-box",
  padding: vars.space["3"],
  border: `1px solid ${vars.color.semantic.border.subtle}`,
  borderRadius: vars.radius.md,
  background: vars.color.semantic.background.surface,
  color: vars.color.semantic.content.primary,
  boxShadow: vars.shadow.md,
});

/** 收起档：只有一条开关，不铺满宽度也不限高。 */
export const collapsedStyle = style({
  width: "auto",
  maxHeight: "none",
  padding: vars.space["2"],
});

/** 一行（左标题 + 右动作）。 */
export const headStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: vars.space["2"],
});

/** 一块设置区（上留 8px 与上面的块分开，顶边一根线）。 */
export const blockStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["2"],
  paddingTop: vars.space["2"],
  borderTop: `1px solid ${vars.color.semantic.border.default}`,
});

/** token 一览（纵向排，8px 缝）。 */
export const tokenListStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["2"],
});

/** 一个 token 的编辑行（1px 描边、radius.sm）。 */
export const tokenRowStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
  padding: vars.space["2"],
  border: `1px solid ${vars.color.semantic.border.subtle}`,
  borderRadius: vars.radius.sm,
});

/** token 的名字与默认值两行。 */
export const tokenMetaStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
  minWidth: 0,
});

/** token 名（等宽 11/16 主字色）。 */
export const tokenNameStyle = style({
  fontFamily: vars.typography.fontFamily.mono,
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  color: vars.color.semantic.content.primary,
  wordBreak: "break-all",
});

/** 默认值与当前生效值（11/16 三级字色）。 */
export const tokenDefaultStyle = style({
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  color: vars.color.semantic.content.tertiary,
  wordBreak: "break-all",
});

/** light / dark 一对输入（两列等宽，8px 缝）。 */
export const pairStyle = style({
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: vars.space["2"],
});

/** 一个输入块（标签 + 控件）。 */
export const fieldStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
});

/** 输入块的标签（11/16 二级字色）。 */
export const labelStyle = style({
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  color: vars.color.semantic.content.secondary,
});

/** 错误消息（12/18 错误色）。 */
export const errorStyle = style({
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
  color: vars.color.semantic.content.danger,
  wordBreak: "break-all",
});

/** 主题投影的 DOM 读数（11/16 三级字色）。 */
export const statusStyle = style({
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  color: vars.color.semantic.content.tertiary,
  wordBreak: "break-all",
});
