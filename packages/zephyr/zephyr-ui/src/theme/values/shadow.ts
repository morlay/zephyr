// 阴影（`shadow`）：五档投影（M3 elevation 用 shadow 表达，不另立 elevation 域）。单值。
//
// sm / md / lg 取上游 `ui-theme/src/styles/gradient-shadow-text.css` 的 --dsw-shadow-lv1 / lv2 / lv3；
// xl 取 --dsw-elevation-prominent 展开（描边色 = 浅色的 --dsw-alias-border-l4）。xs 是更轻的一档（1px 投影）。
import type { ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 阴影五档（`xs` → `xl` 由轻到重）。 */
export const shadowValues: ValueShapeOf<ThemeVars["shadow"]> = {
  xs: "0 1px 2px 0 rgba(0, 0, 0, 0.04)",
  sm: "0 2px 4px 0 rgba(0, 0, 0, 0.05)",
  md: "0 4px 12px 0 rgba(0, 0, 0, 0.02), 0 2px 8px 0 rgba(0, 0, 0, 0.04)",
  lg: "0 0 1px 0 rgba(0, 0, 0, 0.2), 0 0 4px 0 rgba(0, 0, 0, 0.02), 0 12px 32px 0 rgba(0, 0, 0, 0.08)",
  xl: "0 0 0 0.5px rgba(0, 0, 0, 0.16), 0 3px 8px 0 rgba(0, 0, 0, 0.04), 0 0 20px 0 rgba(0, 0, 0, 0.05)",
};
