// 层叠档（`zIndex`）：从底到顶的固定序（dropdown → toast）。单值。
import type { ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 层叠档（浮层 / 弹层 / 提示的固定序）。 */
export const zIndexValues: ValueShapeOf<ThemeVars["zIndex"]> = {
  dropdown: "1000",
  sticky: "1100",
  overlay: "1200",
  modal: "1300",
  popover: "1400",
  toast: "1500",
};
