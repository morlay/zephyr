// 列表行（Gmail / GitHub inbox 的条目行）：行首标记 + 标题 / 摘要 + 行尾副文案，下面接展开的正文。
// 视觉自写（上游 `ui-primitives` 没有同名件；`ListRow` 不吃 ui-sdk primitive 的 part state —— 未读 / 选中是
// props 驱动的 `data-unread` / `data-selected` 属性，行头的可点击态是 ui-sdk `button` 的行为）。
// 所以这一份是纯 `style()` 常量：属性选择器（`&[data-selected="true"]`）与 `globalStyle` 的后代规则
// （锚点就是这些常量类名）表达状态；`data-expanded` 不画视觉（展开与否由 `aria-expanded` + 是否渲染正文表达）。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 一条行（上游 `.row`）：竖列，行间分隔线由行自己画（顶边），同一张卡片里的第一行不画。 */
export const listRowStyle = style({
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
  borderBlockStart: `1px solid ${vars.color.semantic.border.subtle}`,
  selectors: {
    "&:first-child": { borderBlockStart: 0 },
  },
});

/** 行头（上游 `.head`）：三槽一行、12 16 内距（行头与分组头同一个左内距）；三槽**上下居中**——行首
 *  的勾选框、行尾的动作与「标题 + 摘要」的中线对齐（有摘要那两行时不再贴在上头）。 */
export const listRowHeadStyle = style({
  display: "flex",
  alignItems: "center",
  gap: vars.space["3"],
  width: "100%",
  boxSizing: "border-box",
  paddingBlock: vars.space["3"],
  paddingInline: vars.space["4"],
  border: 0,
  background: "transparent",
  font: "inherit",
  textAlign: "left",
  color: "inherit",
});

/** 可点击的行头（上游 `.headButton`）：hover 底 + 焦点环。 */
export const listRowHeadButtonStyle = style({
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: { "&:hover": { background: vars.color.semantic.background.neutral.hover } },
    },
  },
});

/** 静态的行头（上游 `.headStatic`）：不可展开时不装作能点。 */
export const listRowHeadStaticStyle = style({ cursor: "default" });

/** 行首槽（上游 `.leading`）：20px 高的行首格。 */
export const listRowLeadingStyle = style({
  flex: "none",
  display: "inline-flex",
  alignItems: "center",
  height: "20px",
});

/** 未读点的座位（上游 `.dot`）：几何与颜色归 `StateDot`，这里只把它摆成行首槽里的一格。 */
export const listRowDotStyle = style({
  display: "inline-flex",
  alignItems: "center",
  height: "20px",
});

/** 中列（上游 `.main`）：标题与摘要两行紧排（2px 缝是布局尺寸，小于最小刻度）。 */
export const listRowMainStyle = style({
  display: "flex",
  flexDirection: "column",
  rowGap: "2px",
  flex: "1 1 auto",
  minWidth: 0,
});

/** 标题（上游 `.title`）：14/20 主字色、单行截断。 */
export const listRowTitleStyle = style({
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.lg,
  color: vars.color.semantic.content.primary,
});

/** 摘要（上游 `.summary`）：13/20 二级字色、两行截断。 */
export const listRowSummaryStyle = style({
  display: "-webkit-box",
  overflow: "hidden",
  // oxlint-disable-next-line typescript/no-deprecated -- 两行截断要 `-webkit-box` + `-webkit-box-orient: vertical`（标准 `line-clamp` 尚未全支持）。
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: 2,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  color: vars.color.semantic.content.secondary,
});

/** 行尾副文案（上游 `.meta`）：12/18 三级字色、单行。 */
export const listRowMetaStyle = style({
  flex: "none",
  display: "inline-flex",
  alignItems: "center",
  gap: vars.space["2"],
  height: "20px",
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
  color: vars.color.semantic.content.tertiary,
  whiteSpace: "nowrap",
});

/** 展开区（上游 `.body`）：上 12 / 右 24 / 下 20 / 左 38 内距，左 38 与行标题对齐。 */
export const listRowBodyStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["3"],
  minWidth: 0,
  paddingBlockStart: vars.space["3"],
  paddingBlockEnd: vars.space["5"],
  paddingInlineEnd: vars.space["6"],
  // 左 38 = 行头内距 16 + 行首槽 10 + 行内距 12（布局尺寸，不是间距刻度）。
  paddingInlineStart: "38px",
});

// 后代规则（VE 的 selectors 只指向本类）：选中铺行头底、未读把标题加粗。
globalStyle(`${listRowStyle}[data-selected="true"] ${listRowHeadStyle}`, {
  background: vars.color.semantic.background.neutral.hover,
});
globalStyle(`${listRowStyle}[data-unread="true"] ${listRowTitleStyle}`, {
  fontWeight: vars.typography.fontWeight.semibold,
});
