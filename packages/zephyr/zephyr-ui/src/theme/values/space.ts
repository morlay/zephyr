// 间距（`space`）：4px 基准的刻度（1..12 = 4 / 8 / 12 / 16 / 20 / 24 / 28 / 32 / 36 / 40 / 48 / 64 px）。单值。
import type { ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 间距刻度（4px 基准）。 */
export const spaceValues: ValueShapeOf<ThemeVars["space"]> = {
  "1": "4px",
  "2": "8px",
  "3": "12px",
  "4": "16px",
  "5": "20px",
  "6": "24px",
  "7": "28px",
  "8": "32px",
  "9": "36px",
  "10": "40px",
  "11": "48px",
  "12": "64px",
};
