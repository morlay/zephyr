// 主题值的聚合：`themeValuesOf(mode)` 给出一套配色的整棵值树（`createGlobalTheme` 的 values）。
//
// **两次只有色阶不同**：语义颜色与尺度域同一份（语义值引用 `vars.color.scale.*`，深色作用域内自动跟随）。
import { colorScaleValues } from "./color-scale.ts";
import { colorSemanticValues } from "./color-semantic.ts";
import { typographyValues } from "./typography.ts";
import { spaceValues } from "./space.ts";
import { radiusValues } from "./radius.ts";
import { shadowValues } from "./shadow.ts";
import { motionValues } from "./motion.ts";
import { focusRingValues } from "./focus-ring.ts";
import { opacityValues } from "./opacity.ts";
import { zIndexValues } from "./z-index.ts";
import type { ThemeMode, ThemeValueShape } from "./types.ts";

export { colorScaleValues } from "./color-scale.ts";
export { colorSemanticValues } from "./color-semantic.ts";
export type {
  ThemeMode,
  ThemeSides,
  ThemeValueShape,
  ThemeValueSides,
  ValueShapeOf,
} from "./types.ts";

/**
 * 一套配色（`light` / `dark`）的整棵值树：色阶取该模式的一套值，语义颜色与尺度域是同一份单值。
 * @param mode - `light`（`body`）或 `dark`（`body[data-ds-dark-theme]`）。
 * @returns 与契约树同构的值树。
 */
export function themeValuesOf(mode: ThemeMode): ThemeValueShape {
  return {
    color: {
      scale: colorScaleValues[mode],
      semantic: colorSemanticValues,
    },
    typography: typographyValues,
    space: spaceValues,
    radius: radiusValues,
    shadow: shadowValues,
    motion: motionValues,
    focusRing: focusRingValues,
    opacity: opacityValues,
    zIndex: zIndexValues,
  };
}
