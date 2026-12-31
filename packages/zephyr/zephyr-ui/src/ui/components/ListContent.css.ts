// 卡片内的内容区（`ListContainer` 的滚动区里那一层）：flex 列、行紧贴（`gap: 0`）、能收缩（`min-height: 0`），
// 吃掉滚动区剩下的高度（加载 / 空态那一格才能居中）。`src/ui` 面写 `var(--zui-*)` 字面量（这里没有 token）。
import { style } from "@vanilla-extract/css";

/** 内容区：竖列、紧贴、吃高度（`flex: 1 1 auto` + `min-height: 0`）。 */
export const listContentStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: 0,
  flex: "1 1 auto",
  minWidth: 0,
  minHeight: 0,
});
