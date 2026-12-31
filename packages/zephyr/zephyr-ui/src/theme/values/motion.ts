// 动效（`motion`）：时长（fast 120 / normal 160 / slow 240 ms）与缓动曲线。单值。
// 标准曲线取上游 `base.css` 的 --ds-ease-in-out；decelerate / accelerate 是 M3 的 enter / exit 曲线。
import type { ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 动效（时长 / 缓动）。 */
export const motionValues: ValueShapeOf<ThemeVars["motion"]> = {
  duration: {
    fast: "120ms",
    normal: "160ms",
    slow: "240ms",
  },
  ease: {
    standard: "cubic-bezier(0.4, 0, 0.2, 1)",
    decelerate: "cubic-bezier(0, 0, 0.2, 1)",
    accelerate: "cubic-bezier(0.4, 0, 1, 1)",
  },
};
