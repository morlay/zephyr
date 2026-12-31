// 主题值的形状类型：把契约树里每个 leaf 换成可写的 CSS 值文本（`string`），缺键 / 拼错在类型层红。
//
// **只有色阶分模式**（`ThemeSides<T>`）：`color.scale.*` 有 light / dark 两套值；语义颜色与尺度域是单值
// （语义颜色引用 `vars.color.scale.*`，light/dark 只在色阶里分岔，深色作用域内自动跟随）。
import type { ThemeVars } from "../tokens.ts";

/**
 * 一棵值树的形状：契约树上每个 leaf（`var(--…)` 的引用类型）换成可写的 CSS 值文本（`string`）。
 * 值文件与 `createGlobalTheme` 的 values 都按它约束：缺键 / 多键在类型层红。
 */
export type ValueShapeOf<T> = {
  readonly [K in keyof T]: T[K] extends string ? string : ValueShapeOf<T[K]>;
};

/** 两侧值（浅色 `body` 与深色 `body[data-ds-dark-theme]`）—— 只用于色阶：语义与尺度域不进 light/dark。 */
export interface ThemeSides<T> {
  readonly light: T;
  readonly dark: T;
}

/** 一套配色的名字（只有默认配色两套：浅 / 深；用户自定义配色走运行期覆盖层，不进值树）。 */
export type ThemeMode = "light" | "dark";

/** 整棵值树的形状（`themeValuesOf(mode)` 的样子：与契约树同构）。 */
export type ThemeValueShape = ValueShapeOf<ThemeVars>;

/** 整棵值树的浅 / 深两侧（两棵树只在 `color.scale` 上不同）。 */
export type ThemeValueSides = ThemeSides<ThemeValueShape>;
