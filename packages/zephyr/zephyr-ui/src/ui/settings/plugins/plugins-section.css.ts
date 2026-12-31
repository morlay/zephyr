// 设置页左列的插件导航（搜索 + 入口项 + 分组）与右栏详情（空态 / 卡片 / 连接器）。
// 尺寸与字形照上游 `ui-plugin-manager/src/client/MyPluginsWorkspace.module.css`：
// 侧栏 212px + 10px 起边距、搜索框 32px（内嵌图标）、条目行 34px（24px 插图位、13px 字号）、
// 分组标题 14px 三级色、空态图 148px + 标题 16px。
import { globalStyle, style } from "@vanilla-extract/css";

/** 左列导航（0 / 12 / 12 内距，纵向排）。 */
export const navStyle = style({
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  padding: `0 var(--zui-space-3) var(--zui-space-3)`,
  boxSizing: "border-box",
});

/** 搜索框外壳（32px 高、0.5px 描边、radius.md、图标居左）。 */
export const searchFieldStyle = style({
  display: "flex",
  alignItems: "center",
  flex: "none",
  height: 32,
  margin: `var(--zui-space-4) var(--zui-space-1)`,
  padding: `0 var(--zui-space-1) 0 0`,
  boxSizing: "border-box",
  border: `0.5px solid var(--zui-color-semantic-border-strong)`,
  borderRadius: "var(--zui-radius-md)",
  background: "transparent",
  color: "var(--zui-color-semantic-content-tertiary)",
});

/** 搜索框里的图标位（28×32 居中）。 */
export const searchLeadingStyle = style({
  display: "inline-flex",
  flex: "none",
  alignItems: "center",
  justifyContent: "center",
  width: 28,
  height: 32,
});

/** 入口项列表（4px 缝）。 */
export const entryListStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: "var(--zui-space-1)",
});

/** 搜索输入（13/18，占满剩余宽度，无边框）。 */
export const searchStyle = style({
  flex: 1,
  width: 0,
  minWidth: 0,
  marginInlineStart: -2,
  border: 0,
  outline: "none",
  background: "transparent",
  font: "inherit",
  fontSize: "var(--zui-typography-font-size-md)",
  lineHeight: "var(--zui-typography-line-height-md)",
  color: "var(--zui-color-semantic-content-primary)",
  selectors: {
    "&::placeholder": { color: "var(--zui-color-semantic-content-tertiary)" },
  },
});

/** 分组（纵向排）。 */
export const groupStyle = style({
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
});

// 入口项列表之后的第一组、以及组与组之间都留 24px（相邻兄弟选择器锚类名）。
globalStyle(`.${entryListStyle} + .${groupStyle}`, { marginTop: "var(--zui-space-6)" });
globalStyle(`.${groupStyle} + .${groupStyle}`, { marginTop: "var(--zui-space-6)" });

/** 分组头（标题 + 动作，8px 缝，下留 8px）。 */
export const groupHeadStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "var(--zui-space-2)",
  margin: `0 var(--zui-space-2) var(--zui-space-2)`,
});

/** 分组头的动作按钮（22×22 方按钮、radius.sm、三级字色）。 */
export const groupActionStyle = style({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 22,
  height: 22,
  padding: 0,
  border: "none",
  borderRadius: "var(--zui-radius-sm)",
  background: "transparent",
  color: "var(--zui-color-semantic-content-tertiary)",
  font: "inherit",
  fontSize: "var(--zui-typography-font-size-xl)",
  lineHeight: 1,
  cursor: "pointer",
});

/** 分组标题（14/20/400 三级字色）。 */
export const groupTitleStyle = style({
  margin: 0,
  fontSize: "var(--zui-typography-font-size-lg)",
  lineHeight: "var(--zui-typography-line-height-lg)",
  fontWeight: "var(--zui-typography-font-weight-regular)",
  color: "var(--zui-color-semantic-content-tertiary)",
});

/** 组内的条目列（4px 缝）。 */
export const entriesStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: "var(--zui-space-1)",
});

/** 一个入口项（34px 起高、8px 缝、radius.md、13/20 主字色）。 */
export const entryStyle = style({
  display: "flex",
  alignItems: "center",
  gap: "var(--zui-space-2)",
  minHeight: 34,
  padding: `var(--zui-space-1) var(--zui-space-2)`,
  boxSizing: "border-box",
  border: "none",
  borderRadius: "var(--zui-radius-md)",
  background: "transparent",
  cursor: "pointer",
  fontFamily: "inherit",
  fontSize: "var(--zui-typography-font-size-md)",
  lineHeight: "var(--zui-typography-line-height-lg)",
  color: "var(--zui-color-semantic-content-primary)",
  textAlign: "left",
  selectors: {
    '&[data-enabled="false"]': { color: "var(--zui-color-semantic-content-tertiary)" },
  },
  "@media": {
    // 悬停档只在真有 hover 的设备上给（触屏没有 hover）。
    "(hover: hover)": {
      selectors: {
        "&:hover": { background: "var(--zui-color-semantic-background-neutral-hover)" },
      },
    },
  },
});

/** 当前选中的入口项（与悬停底同一档）。 */
export const activeStyle = style({
  background: "var(--zui-color-semantic-background-neutral-hover)",
});

/** 条目行首的插图位（24×24）。 */
export const entryArtworkStyle = style({
  display: "inline-flex",
  flex: "none",
  alignItems: "center",
  justifyContent: "center",
  width: 24,
  height: 24,
});

/** 条目标题（占满剩余宽度、单行省略）。 */
export const entryLabelStyle = style({
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
});

/** 右栏详情（占满剩下的高度，纵向排）。 */
export const detailStyle = style({
  flex: "1 1 auto",
  minWidth: 0,
  minHeight: 0,
  display: "flex",
  flexDirection: "column",
});

/** 插件域空态（居中一列，24 上下内距，三级字色）。 */
export const emptyStyle = style({
  flex: 1,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  paddingBlock: "var(--zui-space-6)",
  color: "var(--zui-color-semantic-content-tertiary)",
});

// 空态里的后代（插图 / 标题 / 说明）走 globalStyle：VE 的 selectors 只许 target 本类。
globalStyle(`.${emptyStyle} > svg`, { flex: "none", marginBottom: "var(--zui-space-3)" });
globalStyle(`.${emptyStyle} h2`, {
  margin: 0,
  color: "var(--zui-color-semantic-content-primary)",
  fontSize: "var(--zui-typography-font-size-xl)",
  lineHeight: "var(--zui-typography-line-height-xl)",
  fontWeight: "var(--zui-typography-font-weight-medium)",
});
globalStyle(`.${emptyStyle} p`, {
  margin: `var(--zui-space-2) 0 0`,
  fontSize: "var(--zui-typography-font-size-lg)",
  lineHeight: "var(--zui-typography-line-height-lg)",
  overflowWrap: "anywhere",
});
