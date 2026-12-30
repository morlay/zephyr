# 自写样式走 vanilla-extract，token 走与上游 cssvar 逐字一致的主题契约

状态：已采纳——本包自写样式表是 `X.css.ts`（vanilla-extract 的 `style()`），token 经 `@morlay/zephyr-ui/theme` 的 `vars` 引用；浅 / 深两套全局主题由 `theme.css.ts` 真的写成 CSS；上游同名件的 `*.module.css` 照旧复用（见[样式走上游的 CSS Modules](./20261003-样式改用上游的CSS-Modules.md)的复用半边）。
背景：自写表里的 `var(--dsw-*)` 是字符串，拼错或上游改名只在运行期静默丢失；主题 8 张样式表的变量名是上游契约，要与上游逐字一致；样式还要类型化，并在 dev 与构建两条链上同形产出。约束：变量名不得被工具改写（hash / camelCase）、`vendor/**` 只读、`--shiki-*` 不进契约、被运行期写入的变量不能被主题规则遮蔽。

## 决定

主题契约是 `@morlay/zephyr-ui/theme` 的 `vars = createGlobalThemeContract(THEME_TOKEN_NAMES, (value) => value ?? "")`：契约树就是语义名字树 `THEME_TOKEN_NAMES`（leaf = 上游 cssvar 名去掉 `--`、含前缀；不另出占位树），按三套主题分层（`design` / `host` / `base` 对应上游 `--dsw-*` / `--dsh-*` / `--ds-*`，不出现前缀层——前缀→套名的表可配置），每套按语义分组、键 camelCase；mapFn 原样返回 leaf 名 → `vars.<语义 path>` = `var(--<上游 cssvar>)`（语义 path 不能 `join("-")` 还原）。生成物是两份 `@generated`：`tokens.generated.ts`（名字树）与 `theme-values.generated.ts`（浅 / 深值树 `THEME_VALUES`，与名字树逐 path 同构、leaf 是默认值表达式——引用契约 token 写成 `vars.<语义 path>` 的模板插值）；`theme.css.ts` 用 `createGlobalTheme` 把两棵值树写成 `body` 与 `body[data-ds-dark-theme]` 两套全局主题。自写样式表是 `.css.ts`（`style()` + `vars.<语义 path>`），构建链（dev vite / 联邦预编译 / 单包构建 / vitest）用同一份 `vanilla-css.ts` 插件（`identOption` 两条链显式同值）。

- 上游 8 张表仍加载（`focus.css` / `scrollbar.css` / `corner-shape.css` 等非 token 规则必需），token 块与主题值同名同值；`overrideTokens`（`body` 内联 style）优先级最高。
- 三组运行期写入的变量不被主题规则遮蔽：`--dsh-hairline-width` 的值树 leaf 是 `inherit`（上游 `installThemeStyles` 按 DPR 内联写在 `<html>`，body 继承、主题不决定它；`THEME_TOKEN_DEFAULTS` 不收它）；6 个字号 / 用户字体表留上游默认（`ThemePresenter` 写 `body` inline，inline 优先于规则）；9 个只在 darwin 平台块声明的写 `initial`（上游 darwin 块 specificity 更高照旧覆盖）。
- 上游同名件继续吃上游 `*.module.css` + 本包差异 `X.extra.module.css`；存量 `*.module.css` 与 `.css.ts` 并存（逐件改），样式判据两侧同一套。
- 默认值查询口 `THEME_TOKEN_DEFAULTS` / `tokenDefaultOf`（`defaults.ts`）运行期从名字树与两棵值树派生（`--<cssvar>` → `{ light, dark }`；`inherit` 不当默认值），theming 面板的默认值 / 占位符 / 重置用。

## 考虑过的选项

1. **继续手写 `var(--dsw-*)` 字符串**：拼错与上游改名都静默，类型层挡不住。
2. **只声明引用、不产出主题值**：默认主题要靠上游 8 张表全量加载；缺表时 `var(--dsw-*)` 落成 guaranteed-invalid。
3. **`@vanilla-extract/vite-plugin` / rollup-plugin**：产出独立 CSS 文件与资源再走各自的 CSS 管线，与「样式内联进 JS 的自包含产物」冲突。
4. **契约 + 逐字变量名 + 同一份插件（选定）**：变量路径拼错在类型层就红；浅 / 深默认值由 `createGlobalTheme` 真的产出、与上游表同名同值；上游升版由生成器一致性判据兜住。

## 后果

- `vars.<语义 path>` 的类型挡住拼错的变量路径；上游变量名变了，生成器重跑与 `just audit` 的「生成物与源一致」（守两份生成物）会红。
- 语义 path 不能 `join("-")` 拼回上游名：契约树的 leaf 就是上游 cssvar 名（含前缀），mapFn 原样返回；跨前缀重名不靠前缀层区分。
- 值树是对 `vars` 的类型安全引用：契约改名 / 删键时值树编译红；`var(--x, fallback)` 的 fallback 在值树里丢掉（主题总会在 `body` 定义每个 token）。
- `createGlobalTheme` 跳不过 leaf（缺键抛错、`null` 被 `String()` 成 `"null"`、空串同样遮蔽继承）：`inherit` 是「主题不决定值」的 CSS-wide keyword，只有 `--dsh-hairline-width` 用它。
- class 名带文件名与局部名（`identOption: "debug"`），两条链显式同值；`style[data-plugin-css]` 按 tag 身份去重同一份样式。
- 样式判据读两类源（`*.module.css` 与 `*.css.ts`）：`*.css.ts` 的 token 只许走 `vars` 或主题前缀的 `var(--*)`、不写颜色字面量、圆角只走 `--dsw-radius-*` 或 999px。
- 本包与生成器只经生成物相接：包不读上游源，重生成走生成器命令（[主题生成器的门面](../../../../../devpackages/theme-generator/README.md)）。

## 判据

1. `vars` 的每个 leaf 是 `var(--dsw-*|--dsh-*|--ds-*)`、逐字等于上游变量名；名字树（= 契约树）/ 浅色值树 / 深色值树逐 path 同构；契约树的 leaf 就是上游 cssvar 名（去 `--`），与 `vars` 里的变量名一一对应。
2. `theme.css.ts` 真的在 `body` 与 `body[data-ds-dark-theme]` 写出浅 / 深默认值；值树里没有裸 `var(--…)` 字符串（引用都是 `vars`）；`--dsh-hairline-width` 两块都只写 `inherit` 且不在 `THEME_TOKEN_DEFAULTS` 里；6 个运行期变量留上游默认、9 个 darwin-only 是 `initial`。
3. 生成物与上游 8 张样式表一致：`just audit` 的「生成物与源一致」与生成器用例（两份生成物都守）。
4. `*.css.ts` 的 token 只走主题契约、不写颜色字面量、圆角只走 `--dsw-radius-*` 或 999px（样式适配判据的 vanilla 一节）。
