// 右栏「会话模式」面板的样式补充：布局原语（`Stack` / `Row` / `Text`）表达不了的那几处——
// 整列滚动容器、折叠组标题行、来源行与三态行的对齐细节、分体主按钮的内侧圆角。
import { style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme/tokens";

/** 面板根：整列滚动，20/24/40 的内边距。 */
export const panelStyle = style({
  height: "100%",
  overflowY: "auto",
  boxSizing: "border-box",
  padding: `${vars.space["5"]} ${vars.space["6"]} ${vars.space["10"]}`,
});

/** 折叠组：顶上一根细分隔线。 */
export const sectionStyle = style({
  borderTop: `1px solid ${vars.color.semantic.border.subtle}`,
});

/** 折叠组标题行：整行可点（左标题 + 右加减号）。 */
export const sectionHeadingStyle = style({
  width: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  background: "none",
  border: 0,
  paddingBlock: vars.space["3"],
  paddingInline: 0,
  font: "inherit",
  fontSize: vars.typography.fontSize.md,
  fontWeight: vars.typography.fontWeight.medium,
  color: "inherit",
  cursor: "pointer",
});

/** 折叠组标题右端的加减号：三级字色。 */
export const sectionIconStyle = style({ color: vars.color.semantic.content.tertiary });

/** 折叠组正文：与标题留 8px 底部间距。 */
export const sectionBodyStyle = style({ paddingBottom: vars.space["2"] });

/** 「恢复默认」：行内纯文本按钮（无底无框、字号 12、下划线）。 */
export const linkButtonStyle = style({
  background: "none",
  border: 0,
  padding: 0,
  font: "inherit",
  fontSize: vars.typography.fontSize.sm,
  color: vars.color.semantic.content.secondary,
  textDecoration: "underline",
  cursor: "pointer",
});

/** 三态行的上下内距（6→8，行与行之间留呼吸）。 */
export const triStateStyle = style({ paddingBlock: vars.space["2"] });

/** 三态行的缩进档（组内逐条时缩进一档）。 */
export const triStateIndentStyle = style({ paddingInlineStart: vars.space["4"] });

/** 三态行的标签列：140px 起宽、吃剩下的宽度、可收缩（窄屏时整行换行）。 */
export const triLabelStyle = style({ flex: "1 1 140px", minWidth: 0 });

/** 可展开的标签按钮：无底无框、字号 13、左对齐。 */
export const labelButtonStyle = style({
  background: "none",
  border: 0,
  padding: 0,
  font: "inherit",
  fontSize: vars.typography.fontSize.md,
  color: "inherit",
  textAlign: "left",
  cursor: "pointer",
});

/** 分体主按钮的左半：右侧两角归零。 */
export const splitLeftStyle = style({
  borderTopRightRadius: 0,
  borderBottomRightRadius: 0,
});

/** 分体主按钮的右半（chevron）：左侧两角归零、窄横内距。 */
export const splitRightStyle = style({
  borderTopLeftRadius: 0,
  borderBottomLeftRadius: 0,
  paddingInline: vars.space["2"],
});
