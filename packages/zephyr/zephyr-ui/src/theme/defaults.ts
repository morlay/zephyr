// token 目录与默认值查询口（theming 面板列目录 / 显示默认值 / 占位符 / 重置用）。
//
// 目录与默认值都从手写的设计源派生：契约树 `THEME_TOKEN_NAMES` 给出每个 token 的语义 path 与 our 变量名
// （`--zui-<path kebab>`）；值树 `themeValuesOf(mode)` 给出该配色的值表达式；把其中的 `var(--zui-…)` 递归展开成
// 字面值，就是面板要显示的默认值（语义颜色因此解析成该 mode 下的实际色值：`--zui-color-semantic-background-base`
// → `#ffffff` / `#151517`）。
import { THEME_TOKEN_NAMES } from "./tokens.ts";
import { themeValuesOf } from "./values/index.ts";
import type { ThemeMode } from "./values/types.ts";

/** 一个 token 的浅 / 深默认值（CSS 值文本）。 */
export interface ThemeTokenDefault {
  readonly light: string;
  readonly dark: string;
}

/** token 的取值类型（面板按它决定输入 / 展示形态）。 */
export type ThemeTokenType =
  | "color"
  | "dimension"
  | "fontFamily"
  | "number"
  | "duration"
  | "easing"
  | "shadow";

/** 目录里的一个 token（theming 面板按它列出 / 编辑 / 覆盖）。 */
export interface ThemeToken {
  /** our 变量名（`--zui-…`：覆盖层（body inline style）写的就是这个名字）。 */
  readonly name: string;
  /** our 语义 path（`color.semantic.background.base`；面板显示与分组用）。 */
  readonly path: string;
  /** 顶层分组（`color` / `typography` / `space` / …）。 */
  readonly group: string;
  /** 取值类型（由 path 判定）。 */
  readonly type: ThemeTokenType;
  /** 浅 / 深默认值（已展开成字面值）。 */
  readonly default: ThemeTokenDefault | undefined;
}

/** 是不是普通对象（语义树的组）。 */
function isGroup(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** 按语义 path 在一棵树里取 leaf（取不到就是 undefined）。 */
function leafAt(tree: unknown, path: readonly string[]): string | undefined {
  let node: unknown = tree;
  for (const segment of path) {
    if (!isGroup(node)) return undefined;
    node = node[segment];
  }
  return typeof node === "string" ? node : undefined;
}

/** 遍历契约树收集 our 变量名（`zui-…`）→ 语义 path。 */
function varPathsOf(
  names: unknown,
  path: readonly string[] = [],
  out: Map<string, readonly string[]> = new Map(),
): Map<string, readonly string[]> {
  if (!isGroup(names)) return out;
  for (const [key, value] of Object.entries(names)) {
    const childPath = [...path, key];
    if (typeof value === "string") {
      out.set(value, childPath);
      continue;
    }
    varPathsOf(value, childPath, out);
  }
  return out;
}

/** 两套配色的值树（展开用）。 */
const VALUES_OF: Readonly<Record<ThemeMode, unknown>> = {
  light: themeValuesOf("light"),
  dark: themeValuesOf("dark"),
};

/** `our 变量名 → 语义 path` 索引。 */
const VAR_PATHS = varPathsOf(THEME_TOKEN_NAMES);

/** `var(--zui-<变量名>)` 的引用（展开用）。 */
const OUR_VAR_REF = /var\(--(zui-[a-z0-9-]+)\)/gu;

/** 展开的层数上限（值树无环；这里是防手改的护栏）。 */
const MAX_DEPTH = 16;

/**
 * 把一个值里的 `var(--zui-…)` 递归展开成 `mode` 那一侧的实际值。
 * @param text - CSS 值文本（含 our 变量引用）。
 * @param mode - `light` 或 `dark`。
 * @returns 展开后的 CSS 值文本。
 */
function expandValueOf(text: string, mode: ThemeMode): string {
  let current = text;
  for (let depth = 0; depth < MAX_DEPTH; depth += 1) {
    if (!current.includes("var(--zui-")) return current;
    const next = current.replace(OUR_VAR_REF, (whole, varName: string) => {
      const path = VAR_PATHS.get(varName);
      if (path === undefined) return whole;
      const value = leafAt(VALUES_OF[mode], path);
      return value === undefined ? whole : expandValueOf(value, mode);
    });
    if (next === current) return current;
    current = next;
  }
  return current;
}

/**
 * 由语义 path 判定取值类型。
 * @param path - 语义 path 的各段。
 * @returns 类型。
 */
function typeOfPath(path: readonly string[]): ThemeTokenType {
  const [group = "", second] = path;
  switch (group) {
    case "color":
      return "color";
    case "typography":
      if (second === "fontFamily") return "fontFamily";
      if (second === "fontWeight") return "number";
      return "dimension";
    case "space":
    case "radius":
      return "dimension";
    case "shadow":
      return "shadow";
    case "motion":
      return second === "duration" ? "duration" : "easing";
    case "focusRing":
      return second === "color" ? "color" : "dimension";
    case "opacity":
    case "zIndex":
      return "number";
    default:
      return "dimension";
  }
}

/** 遍历契约树，按语义顺序收集目录项。 */
function tokensUnder(names: unknown, path: readonly string[] = []): ThemeToken[] {
  if (!isGroup(names)) return [];
  const out: ThemeToken[] = [];
  for (const [key, value] of Object.entries(names)) {
    const childPath = [...path, key];
    if (typeof value !== "string") {
      out.push(...tokensUnder(value, childPath));
      continue;
    }
    const light = leafAt(VALUES_OF.light, childPath);
    const dark = leafAt(VALUES_OF.dark, childPath);
    const resolved =
      light === undefined || dark === undefined
        ? undefined
        : { light: expandValueOf(light, "light"), dark: expandValueOf(dark, "dark") };
    out.push({
      name: `--${value}`,
      path: childPath.join("."),
      group: childPath[0] ?? "",
      type: typeOfPath(childPath),
      default: resolved,
    });
  }
  return out;
}

/** our design system 的 token 目录（theming 面板按它列目录 / 编辑 / 覆盖）。 */
export const THEME_TOKENS: readonly ThemeToken[] = tokensUnder(THEME_TOKEN_NAMES);

/**
 * 按 our 变量名查该配色下的默认值（语义颜色解析成 scale 在该 mode 下的实际色值）。
 * @param name - our 变量名（`--zui-…`）。
 * @param mode - `light`（默认）或 `dark`。
 * @returns 默认值文本；未知名字就是 undefined。
 */
export function tokenDefaultOf(name: string, mode: ThemeMode = "light"): string | undefined {
  const token = THEME_TOKENS.find((item) => item.name === name);
  return token?.default?.[mode];
}
