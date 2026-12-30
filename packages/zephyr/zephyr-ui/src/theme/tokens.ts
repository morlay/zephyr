// 主题契约：`vars.<语义 path>` 生成 `var(--<上游 cssvar>)`，**变量名与上游逐字一致**。
//
// 契约树就是生成物的 `THEME_TOKEN_NAMES`（leaf = 上游 cssvar 名去掉 `--`）：
//   `createGlobalThemeContract(THEME_TOKEN_NAMES, (value) => value ?? "")` →
//   `vars.design.color.alias.bg.base` = `var(--dsw-alias-bg-base)`（不是 hash 名、不被 camelCase 改写）。
// 浅 / 深两套值由 `theme.css.ts` 的 `createGlobalTheme` 真的产成 CSS（`body` 与 `body[data-ds-dark-theme]`）。
import { createGlobalThemeContract } from "@vanilla-extract/css";
import { THEME_TOKEN_NAMES } from "./tokens.generated.ts";

/** 上游主题变量名的契约（leaf 是变量名：`dsw-alias-bg-base` → `var(--dsw-alias-bg-base)`）。 */
export const vars = createGlobalThemeContract(THEME_TOKEN_NAMES, (value) => value ?? "");

/** 契约对象的类型（组件里接一份 `vars` 时用）。 */
export type ThemeVars = typeof vars;
