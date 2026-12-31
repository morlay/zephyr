# 自写样式走 vanilla-extract，token 走自有 design system 的主题契约

状态：已采纳（已落成）——本包样式全部是 `X.css.ts`（vanilla-extract 的 `style()` / `recipe()` / `slotsRecipe()`），token 经 `@morlay/zephyr-ui/theme` 的 `vars` 引用（`src/ui/` 面引不到 `src/theme`，写 `var(--zui-*)` 字符串，由契约判据兜底）；浅 / 深两套全局主题由 `theme.css.ts` 真的写成 CSS；上游同名件的表已全部重写进本包 `.css.ts`（不再 import 上游 `*.module.css`；[旧的「样式走上游的 CSS Modules」](./20261003-样式改用上游的CSS-Modules.md)已 superseded）。
背景：自写表里的 `var(--dsw-*)` 是字符串，拼错或上游改名只在运行期静默丢失；样式还要类型化，并在 dev 与构建两条链上同形产出；主题要是我们自己的 design system（189 leaf：色阶 72 / 语义 54 / 尺度域 63，只有色阶分 light / dark）。约束：`vendor/**` 只读、变量名不得被工具改写（hash / camelCase）、被运行期写入的变量不能被主题规则遮蔽、设计源可读可改。

## 决定

主题契约是 `@morlay/zephyr-ui/theme` 的 `vars = createGlobalThemeContract(THEME_TOKEN_NAMES, (value) => value ?? "")`：契约树 `THEME_TOKEN_NAMES` 是自有 design system 的语义名字树（189 个 leaf，leaf = our 变量名 `zui-<path kebab>`：`color.scale.<色系>.<1..12>` / `color.semantic.<property>.<semantic>.<role>` / 尺度域），mapFn 原样返回 → `vars.<语义 path>` = `var(--zui-<语义 path kebab>)`。

- **只有色阶分模式**：`values/color-scale.ts` 用 `ThemeSides<T>` 写 light / dark 两套值；`color-semantic.ts` 与尺度域是单值（语义值只引用 `vars.color.scale.*`，深色作用域内自动跟随）。`theme.css.ts` 两次 `createGlobalTheme` 写成 `body` 与 `body[data-ds-dark-theme]` 两套全局主题。
- **构建链**：dev vite / 联邦预编译 / 单包构建 / vitest 用同一份 `vanilla-css.ts` 插件（`identOption` 两条链显式同值）；虚拟 `.css.ts` 模块里的裸导入（recipe 生成的 `@vanilla-extract/recipes/createRuntimeFn`）在 `resolveId` 换回真实 importer 路径再解析（`zephyr-dev/src/cordis-assets/vanilla-css.ts` 与 `devkit/src/build/vanilla-css.ts` 同形）；新出口 `@morlay/zephyr-ui/styles` 给 `slotsRecipe` / `createSlotsRecipe`（`addRecipe` 序列化的导入目标）。
- **上游映射后置**：`--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 的映射 / 复写未做——上游 8 张表（`focus.css` / `scrollbar.css` / `corner-shape.css` 等非 token 规则）仍随主题行加载；组件视觉全部在我们自己的 `.css.ts`（读 our semantic，`--dsw-*` 零出现）；配色只参考上游关键色，不逐条 parity。
- **目录与默认值**：`THEME_TOKENS`（189 项，带 `type` 与浅 / 深默认值）与 `tokenDefaultOf(name, mode?)`（`defaults.ts`）运行期从契约树与两棵值树派生；语义颜色的默认值展开成该配色的实际色值。

## 考虑过的选项

1. **继续手写 `var(--dsw-*)` 字符串**：拼错与上游改名都静默，类型层挡不住。
2. **契约沿用上游 cssvar 名（`--dsw-*` / `--dsh-*` / `--ds-*` 逐字一致）**：否掉——那是上游的命名空间与层级，不是我们的设计；our 的树要有自己的命名与域，上游名只属映射阶段。
3. **light / dark 也进语义值**：否掉——语义值写两份就会漏一侧；`ThemeSides<T>` 在类型层把 light / dark 圈在色阶里。
4. **生成器 + `@generated` 值树**：否掉——design system 是设计，要可读可改（见[自有 design system](../designs/20261230-自有design-system.md)）。
5. **`@vanilla-extract/vite-plugin` / rollup-plugin**：产出独立 CSS 文件与资源再走各自的 CSS 管线，与「样式内联进 JS 的自包含产物」冲突。

## 后果

- `vars.<语义 path>` 的类型挡住拼错的变量路径；契约改名 / 删键时值树与样式编译红；组件样式只读语义颜色，读不到 `vars.color.scale.*`（判据拦）。
- 值树是对 `vars` 的类型安全引用；`createGlobalTheme` 跳不过 leaf（缺键抛错），每个 token 都有默认值。
- class 名带文件名与局部名（`identOption: "debug"`），两条链显式同值；`style[data-plugin-css]` 按 tag 身份去重同一份样式。
- `--dsw-*` 的过渡期例外已随上游表重写一起删除（判据白名单为空）：`*.css.ts` 里出现任何 `--dsw-*` 都红（注释不算）；字面量 `var(--*)` 只走 `--zui-*` 或登记的运行时变量（业务包 / ui-sdk 内联写的，逐名登记且必须真被用到，防过期）。

## 判据

1. `vars` 的每个 leaf 是 `var(--zui-…)`；契约树 / 浅色值树 / 深色值树逐 path 同构；leaf = our 变量名且唯一；两套值只有 `color.scale.*` 不同。
2. 手写设计源里没有生成物（`@generated` / 文件名含 `generated`）、没有上游变量名与 `THEME_COMPAT`；`theme.css.ts` 的产出只有 `--zui-*`。
3. `THEME_TOKENS` 的项数、分组、`type` 与浅 / 深默认值与契约树 / 值树一致。
4. `*.css.ts` 的 token 只走主题契约、只读语义颜色、不写字面量（允许清单外）、`--dsw-*` 零出现；`var(--*)` 只走 `--zui-*` 或登记的运行时变量。
