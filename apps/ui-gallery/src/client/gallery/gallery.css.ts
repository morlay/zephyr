// gallery 页面的版式：分组区块、目录入口排与导航行。
// 组件示例卡片自己的样式在 zephyr-ui 的 `__examples__` 里（examples 自带，不反向依赖 app）。
import { style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme";

/** 一个区块（纵向排，12px 缝）。 */
export const sectionStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["3"],
});

/** 外壳的导航行（换行、底边线、下留 8px）。 */
export const navStyle = style({
  flexWrap: "wrap",
  borderBottom: `1px solid ${vars.color.semantic.border.subtle}`,
  paddingBottom: vars.space["2"],
});

/** 面包屑里的分隔位（左右各 4px）。 */
export const breadcrumbStyle = style({
  display: "inline-flex",
  alignItems: "center",
  marginLeft: vars.space["1"],
  marginRight: vars.space["1"],
});

/** 组件目录的入口排（换行，8px 缝）。 */
export const catalogStyle = style({
  display: "flex",
  flexWrap: "wrap",
  gap: vars.space["2"],
});

/** 场景里撑满宽度的控件（列表组 / 字段那一列）。 */
export const blockStyle = style({ width: "100%" });
