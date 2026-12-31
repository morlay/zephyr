// 圆角（`radius`）：xs 3 / sm 6 / md 9 / lg 12 / xl 16 / full 999 px。单值。
import type { ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 圆角刻度（`full` 是胶囊 / 全圆，配 `corner-shape: round` 用）。 */
export const radiusValues: ValueShapeOf<ThemeVars["radius"]> = {
  xs: "3px",
  sm: "6px",
  md: "9px",
  lg: "12px",
  xl: "16px",
  full: "999px",
};
