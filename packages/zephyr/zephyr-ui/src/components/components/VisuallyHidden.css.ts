// 视觉隐藏但仍可被辅助技术读到（不是 `display: none`，那会连读屏一起藏掉）。
// 无上游同名件；手法照 `@ui-sdk/core/dist/layer.css` 的视觉隐藏规则（`position: absolute` + 1px 盒 +
// `clip-path: inset(50%)` + `white-space: nowrap`，并把 `margin` / `padding` / `border` 归零，
// 免得外面给的盒模型把它撑出 1px）。纯静态，`style()` 常量。
import { style } from "@vanilla-extract/css";

/** 视觉隐藏（读屏可读、不占位）的样式。 */
export const visuallyHiddenStyle = style({
  position: "absolute",
  width: "1px",
  height: "1px",
  margin: "0",
  padding: "0",
  border: "0",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
});
