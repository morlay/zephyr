// 列表头的一行（对齐 GitHub PR 列表的卡片头形态）：左是「全选」那一格，右是筛选器与动作；
// `children`（批量条 / 提示）另起一行。它在 `ListContainer` 的浅灰 `header` 槽里，自己不画底色 / 底线。
// `src/ui` 面写 `var(--zui-*)` 字面量（不引 `src/theme`）。
import { style } from "@vanilla-extract/css";

/** 整块：一列（第一行 + 可选的 `children` 行），gap 12。 */
export const listHeaderStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: "var(--zui-space-3)",
  minWidth: 0,
});

/** 第一行：可换行、align center、两端分布（左 `select`，右 `filters` + `actions`）。
 *  `min-height: 32` 把行高钉在控件那一档（下拉 32 高 / 按钮 28 高都在同一中线）——两态切换（筛选器 ↔ 批量动作）不跳。 */
export const listHeaderRowStyle = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "var(--zui-space-3)",
  minWidth: 0,
  minHeight: 32,
});

/** 左格（`select` + `leading`）：不收缩，内部 gap 12（会话页是「全选 + 已选计数」，统计页是维度分段控件）。 */
export const listHeaderLeadingStyle = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "var(--zui-space-3)",
  flex: "none",
  minWidth: 0,
});

/** 左格里的 `select` 那一格：内部 gap 8（「全选本页」与「已选 N 条」同一格）。 */
export const listHeaderSelectStyle = style({
  display: "flex",
  alignItems: "center",
  gap: "var(--zui-space-2)",
  minWidth: 0,
});

/** 右侧一组（筛选器 + 动作）：吃剩下的宽并贴右（没有 `select` 时也贴右）。 */
export const listHeaderTrailingStyle = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: "var(--zui-space-3)",
  flex: "1 1 auto",
  minWidth: 0,
});

/** 右侧一组在没有 `select` 时靠左（整行只有筛选器时左起，不贴右）。 */
export const listHeaderTrailingStartStyle = style({
  justifyContent: "flex-start",
});

/** `children` 那一行（批量条 / 提示）：另起一行、竖列、gap 12。 */
export const listHeaderBodyStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: "var(--zui-space-3)",
  minWidth: 0,
});
