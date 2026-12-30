# @local/theme-generator

把上游 `ui-theme` 的 8 张样式表（+ 运行期写入变量的默认值）解析成本仓的主题**语义树**，生成 `packages/zephyr/zephyr-ui/src/theme/` 的两份生成物：`tokens.generated.ts`（语义契约树 / 名字树 `THEME_TOKEN_NAMES`，leaf = 上游 cssvar 名去 `--`）与 `theme-values.generated.ts`（浅 / 深值树 `THEME_VALUES`）。

## 与 `@local/contract-generator` 的边界

输入相同（上游源码），产物与写区不同，所以是两个包。

- **产出**：本包产的是**主题变量**（名字树（= 契约树）+ 浅 / 深值树，不拍平）；contract-generator 产的是契约 / 端点面。
- **写区**：本包只写 `packages/zephyr/zephyr-ui/src/theme/` 的 `tokens.generated.ts` 与 `theme-values.generated.ts`；contract-generator 写 `src/{contract,endpoint}` 与 slots / locales。
- **消费者**：`@morlay/zephyr-ui/theme`（`vars` 契约、`theme.css.ts` 的两套全局主题、默认值查询口 `THEME_TOKEN_DEFAULTS` / `tokenDefaultOf`——查询口运行期从名字树与值树派生）与预览 app 的 theming 面板。

## 输入

1. 上游 `ui-theme/src/styles/*.css` 的 8 张表（`--dsw-*` / `--dsh-*` / `--ds-*` 的声明；`--shiki-*` 不进契约）。
2. 运行期写 DOM 的主题变量（上游 `ui-theme/src/client/styles.ts` 与 `zephyr-ui` 的 `theme-presenter.ts` 这两个源文件）——按写入点分三组：写在祖先 `html` inline 的取 `inherit`（`THEME_INHERITED_TOKENS`）；写在 `body` inline 的留上游默认（`THEME_RUNTIME_DEFAULTS`，inline 优先于规则不遮蔽）；只在 darwin 平台块声明的写 `initial`。

## 规则

1. **语义分层、名字逐字对齐**：顶层是三套主题的语义名 `design` / `host` / `base`（对应上游 `--dsw-*` / `--dsh-*` / `--ds-*`；前缀可配置、不成为语义层，只出现在名字树的 leaf 与注释里）；每套按语义分组（design 的颜色三层 static 基础色阶 / alias 衍生语义 / specific 组件特有与尺度；host 的字号 / 字体族 / 滚动条 / 发丝线；base 的动效与代码字族），键全 camelCase（`-` 分段合并成驼峰）；跨前缀重名不靠前缀层区分。契约的 mapFn 原样返回 leaf 名 → `vars.<语义 path>` = `var(--<上游 cssvar>)`（语义 path 不能 `join("-")` 还原）。
2. **生成物只出同构的树、不拍平**：契约树就是名字树 `THEME_TOKEN_NAMES`（leaf = 上游 cssvar 名去掉 `--`、含前缀；不另出占位树）；值树（浅 / 深）leaf 是 TS 表达式——默认值里对契约 token 的 `var(--x)` 一律写成 `vars.<语义 path>` 的模板插值（类型安全），纯字面值保持字符串；`var(--x, fallback)` 的 fallback 丢掉（主题总会在 `body` 定义每个 token）。
3. **默认值只取「默认」那几块**：带 `[data-platform` 的（darwin 覆盖）不进；带 `[data-ds-dark-theme]` 的归深色；`:root` / `body` / `body *` 归浅色；缺一侧用另一侧补；只在 darwin 平台块声明的写 `initial`；值图有环就抛。
4. **运行期变量不被主题遮蔽**：`--dsh-hairline-width` 由上游 `installThemeStyles` 按 DPR **内联写在 `<html>`** 上——主题在 `body` 写静态默认（0.5px）会优先于继承、把 DPR 值遮蔽掉，所以值树写 `inherit`（body 取祖先 html 的计算值；祖先没设时仍是「无值」，上游 `var(--dsh-hairline-width, 0.5px)` 的 fallback 兜底）。`createGlobalTheme` 跳不过 leaf：`assignVars` 的合同校验缺键抛错、`null` 会被 `String()` 成 `"null"`、空串会声明空值同样遮蔽继承。写在 `body` inline 的字号 / 用户字体表（`ThemePresenter`）inline 优先于规则，不会被遮蔽，且值树内部有 token 依赖它们，所以留在 `THEME_RUNTIME_DEFAULTS`。

## 用法

```sh
# 生成（仓库根，幂等）
pnpm exec node devpackages/theme-generator/src/cli.ts
```

改上游样式表后**必须重跑**：一致性判据（`src/__tests__/theme-tokens.spec.ts`）与 `just audit` 的「生成物与源一致」都会在没重跑时红（audit 与用例都守两份生成物）。

## 判据

- 两份生成物文本 = 读上游源 → 解析 → 渲染的结果（不一致红）；
- 语义归类：每个变量有且只有一个语义落点（三套顶层、无撞键）；语义 path 抽样（三套的语义分组与 camelCase 叶）；
- 值树 leaf：契约引用走 `vars.<语义 path>` 的模板插值、纯字面值保持字符串；值树里没有裸 `var(--…)` 字符串；值图有环就抛；
- 名字树 leaf = 上游 cssvar 名去掉 `--`、前缀与所在套对齐；生成物只出同构的树（不拍平）；无静态默认值的变量清单（运行期写入 / darwin 平台块 / 由祖先 html inline 决定值的 `inherit` 标记）；
- 值树的 `inherit` 只有 `--dsh-hairline-width` 一个（`THEME_INHERITED_TOKENS`）；主题规则不得把线宽写死成具体长度。
