// 主题默认值的查询口（theming 面板显示默认值 / 占位符 / 重置用）。
//
// 生成物不拍平：它只有同构的语义树（`THEME_TOKEN_NAMES` + `THEME_VALUES.light` / `.dark`）。默认值索引
// 在这里**运行期派生**：遍历名字树，按同一 path 在浅 / 深两棵值树里取值 → `--<cssvar>` → `{ light, dark }`
// （值树 leaf 是表达式，求值后就是上游默认值原文）。
//
// 值树里写 `inherit` 的 leaf 不是默认值：那是「主题不决定值，运行期由祖先（html inline）写」的标记
// （`--dsh-hairline-width`，上游 `installThemeStyles` 按 DPR 写在 `<html>` 上），查询口把它当无默认值。
import { THEME_TOKEN_NAMES } from "./tokens.generated.ts";
import { THEME_VALUES } from "./theme-values.generated.ts";

/** 一个 token 的浅 / 深默认值（上游样式表里的原文，可能含 `var(...)`）。 */
export interface ThemeTokenDefault {
  readonly light: string;
  readonly dark: string;
}

/** 是不是普通对象（语义树的组）。 */
function isGroup(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** 值树里「不由主题决定、取祖先的计算值」的标记（不是默认值：查询口不把它当默认值报出去）。 */
const INHERITED_MARK = "inherit";

/** 按语义 path 在一棵树里取 leaf（取不到、或是 inherit 标记就是 undefined）。 */
function leafAt(tree: unknown, path: readonly string[]): string | undefined {
  let node: unknown = tree;
  for (const segment of path) {
    if (!isGroup(node)) return undefined;
    node = node[segment];
  }
  return typeof node === "string" && node !== INHERITED_MARK ? node : undefined;
}

/** 遍历名字树，收集 `--<cssvar>` → 浅 / 深默认值。 */
function defaultsUnder(
  names: unknown,
  path: readonly string[] = [],
): [string, ThemeTokenDefault][] {
  if (!isGroup(names)) return [];
  const out: [string, ThemeTokenDefault][] = [];
  for (const [key, value] of Object.entries(names)) {
    const childPath = [...path, key];
    if (typeof value === "string") {
      const light = leafAt(THEME_VALUES.light, childPath);
      const dark = leafAt(THEME_VALUES.dark, childPath);
      if (light !== undefined && dark !== undefined) out.push([`--${value}`, { light, dark }]);
      continue;
    }
    out.push(...defaultsUnder(value, childPath));
  }
  return out;
}

/**
 * 上游 cssvar 名 → 浅 / 深默认值（运行期从同构的三棵树派生；theming 面板按 `token.name` 查）。
 * 只收生成物里有默认值的 token（477 / 478 个：运行期写入的取上游 fallback / theme-settings 默认；
 * `--dsh-hairline-width` 的值是 `inherit`——由祖先 html inline 按 DPR 写，主题不给默认值）。
 */
export const THEME_TOKEN_DEFAULTS: Readonly<Record<string, ThemeTokenDefault>> = Object.fromEntries(
  defaultsUnder(THEME_TOKEN_NAMES),
);

/**
 * 按上游 cssvar 名（`--dsw-…`）查浅 / 深默认值。
 * @param cssVarName - 上游 cssvar 名（带 `--`）。
 * @returns 浅 / 深默认值；不在表里就是 undefined。
 */
export function tokenDefaultOf(cssVarName: string): ThemeTokenDefault | undefined {
  return THEME_TOKEN_DEFAULTS[cssVarName];
}
