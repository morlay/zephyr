// 筛选器组：一行可换行的筛选控件（`role="group"` + 无障碍名，`data-role="filters"`）。
// `src/ui` 面写 `var(--zui-*)` 字面量（不引 `src/theme`）。
import { style } from "@vanilla-extract/css";

/** 筛选器组：一行（wrap、align center、gap 12），由调用方放具体控件（下拉 / 勾选框…）。 */
export const filtersStyle = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "var(--zui-space-3)",
  minWidth: 0,
});
