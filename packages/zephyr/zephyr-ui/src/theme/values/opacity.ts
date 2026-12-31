// 透明度（`opacity`）：禁用态与 M3 state layer 的两档叠色浓度。单值。
// `disabled` 取上游禁用视觉的 0.4（Button / Pill / Checkbox 的 `:disabled` 都是它）。
import type { ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 透明度（禁用 0.4；state layer hover 0.08 / active 0.12）。 */
export const opacityValues: ValueShapeOf<ThemeVars["opacity"]> = {
  disabled: "0.4",
  stateHover: "0.08",
  stateActive: "0.12",
};
