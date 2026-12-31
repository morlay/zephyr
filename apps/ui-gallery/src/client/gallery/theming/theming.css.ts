// 主题页的表单细节：token 每行一对 light / dark 输入、字段标签、错误与状态读数。
// 页面骨架（题区 / 分节 / 侧栏 / TOC）归 `../gallery.css.ts`；这里只管主题表单自己。
// 颜色 / 描边 / 底色一律走 our 主题 token（`vars.color.semantic.*` / `vars.radius.*`）。
import { style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme";

/** 主题页的页面根（`data-role="gallery-theming"`）：题区与三节的纵向排（32px 缝）。 */
export const themingStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["8"],
});

/** 表单列（外观 / 字体两节）：控件与说明都限制在这一列里（≈440px），不横跨整页的 960 宽。 */
export const formColumnStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["3"],
  width: "100%",
  maxWidth: 440,
  boxSizing: "border-box",
});

/** 窄输入（字号的数字框）：不拉满一列。 */
export const shortFieldStyle = style({ maxWidth: 120 });

/** inline-grid 的控件在 flex 列里不被拉伸（分段控件保持内容宽）。 */
export const inlineControlStyle = style({ alignSelf: "flex-start" });

/** 一行（左标题 + 右动作）。 */
export const headStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: vars.space["2"],
});

/** 一块设置区（纵向排，8px 缝；顶边一根线把它与上面的块分开）。 */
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

/** token 的名字与默认值几行。 */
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
