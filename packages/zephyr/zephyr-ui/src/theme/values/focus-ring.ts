// 焦点环（`focusRing`）：线宽 / 偏移 / 颜色。单值；颜色引用语义边框 `border.focus`（焦点环不另起一套颜色）。
// 线宽取上游 `focus.css` 的 --dsw-focus-ring-width。
import { vars, type ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 焦点环（2px 线宽、2px 偏移；颜色 = `color.semantic.border.focus`）。 */
export const focusRingValues: ValueShapeOf<ThemeVars["focusRing"]> = {
  width: "2px",
  offset: "2px",
  color: vars.color.semantic.border.focus,
};
