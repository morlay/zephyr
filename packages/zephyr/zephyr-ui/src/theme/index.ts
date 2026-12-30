// 主题的出口面：`@morlay/zephyr-ui/theme`。
//
// · `vars`：契约 —— `vars.<语义 path>` 编译成 `var(--<上游 cssvar>)`，变量名与上游 `ui-theme` 逐字一致；
// · `theme.css.ts`：浅 / 深两套全局主题由 `createGlobalTheme` 真的产出（`vars` 从那里转出，引入即生效）；
// · `tokenDefaultOf` / `THEME_TOKEN_DEFAULTS`：默认值查询口（运行期从名字树 + 两棵值树派生）。
export { vars } from "./theme.css.ts";
export type { ThemeVars } from "./tokens.ts";
export { THEME_TOKEN_DEFAULTS, tokenDefaultOf, type ThemeTokenDefault } from "./defaults.ts";
