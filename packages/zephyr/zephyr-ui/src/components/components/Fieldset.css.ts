// 字段组：复位浏览器给 `fieldset` 的边框 / 内距，组内是一列（组名 + 控件）。
// 题头里「`header` 小字 → 题目」紧（4px = `space.1`，照上游 `.eyebrow` 的 5px），「题目 → 控件」分开
// （12px = `space.3`，上游 `questionTitle` → `.options` 是 margin 8 + padding 4 = 12）。
// 控件自身不带纵向外边距，这两段节奏只由这里给（判据 `fieldset-spacing`）。
// 纯静态（`fieldset` 不是 ui-sdk primitive 的 part）：两个 `style()` 常量。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 字段组的外框（一列 + 题目到控件的 12px 缝）。 */
export const fieldsetStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["3"],
  minWidth: "0",
  margin: "0",
  padding: "0",
  border: "0",
});

/** 题头（`legend`：小字 → 题目 4px 缝）。 */
export const fieldsetLegendStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
  padding: "0",
});
