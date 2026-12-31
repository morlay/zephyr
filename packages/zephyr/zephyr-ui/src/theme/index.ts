// 主题的出口面：`@morlay/zephyr-ui/theme`。
//
// · `vars`：our design system 的主题契约 —— `vars.<our path>` 编译成 `var(--zui-<path kebab>)`
//   （契约树 `THEME_TOKEN_NAMES` 在 `tokens.ts`，色阶按 light / dark 两套值、语义与尺度域单值，按域手写在 `values/`）；
// · `theme.css.ts`：浅 / 深两套全局主题（`createGlobalTheme` 把两套值写进 CSS）；`vars` 从那里转出，引入即生效
//   （上游 `--dsw-*` 的运行时映射 / 复写是后续阶段，这里不做）。**装配面不用自己引这里**：`theme/theme.css.ts` 已在
//   UI 面出口 `src/ui/index.ts`（`@morlay/zephyr-ui/ui`）注册一次，装 `provideUi()`（含 `provideClientChain()`）的应用自动带上；
//   只有不走 `provideUi()` 的手写装配才要 `import "@morlay/zephyr-ui/theme"` 一次；
// · `textStyle`：排版 role 的类名（`heading1..3` / `title` / `body` / `label` / `caption` / `code`）；
// · `THEME_TOKENS` / `tokenDefaultOf`：our token 目录与默认值查询口（theming 面板用）。
export { vars } from "./theme.css.ts";
export type { ThemeVars } from "./tokens.ts";
export { textStyle } from "./text-styles.css.ts";
export {
  THEME_TOKENS,
  tokenDefaultOf,
  type ThemeToken,
  type ThemeTokenDefault,
  type ThemeTokenType,
} from "./defaults.ts";
