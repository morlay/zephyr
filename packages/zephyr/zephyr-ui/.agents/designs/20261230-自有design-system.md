# 自有 design system

状态：已实现——主题是我们自己的 design system，契约树与值手写在 `packages/zephyr/zephyr-ui/src/theme/`（193 leaf）；组件样式全是 `*.css.ts`（`recipe` / `slotsRecipe` / `style()` 常量），本包 `src/` 与 `apps/ui-gallery/src/` 的自有 `*.module.css` 归零，上游 20 张表的视觉全部重写进本包 `.css.ts`（不再 import 上游 `*.module.css`，`--dsw-*` 清零）；上游 `--dsw-*` 映射 / 复写后置。
上行：[行为与渲染分层](./20261214-行为与渲染分层.md)
关联：[ADR 自写样式走 vanilla-extract 的主题契约](../adrs/20261230-自写样式走vanilla-extract的主题契约.md) · [ADR 组件样式是 recipes 且与 ui-sdk 对应](../adrs/20261230-组件样式是recipes且与ui-sdk对应.md) · [组件陈列与主题预览](./20261230-组件陈列与主题预览.md) · [本包如何写](../standards/HOW_TO_WRITE.md) · [本包如何验证](../standards/HOW_TO_VERIFY.md) · [术语表](../GLOSSARY.md)

## 背景与问题

主题要有一套我们自己的 design system，而不是把上游 `--dsw-*` 换个名字：组件样式要类型安全地读 token、theming 面板要列出 token 目录与默认值、浅 / 深两套都要真的产成 CSS，组件样式还要能被状态驱动（recipe）。约束：`vendor/**` 只读；设计源可读可改（手写，不做生成物）。范围：`src/theme/` 的契约树、值、主题产出、排版 role、目录与默认值查询口；`src/styles/` 的 `slotsRecipe`。非目标：上游 `--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 的映射与复写（后置）；存量自有 `*.module.css` 到 `*.css.ts` 的批量迁移（阶段 B）。
主题要有一套我们自己的 design system，而不是把上游 `--dsw-*` 换个名字：组件样式要类型安全地读 token、theming 面板要列出 token 目录与默认值、浅 / 深两套都要真的产成 CSS，组件样式还要能被状态驱动（recipe）。约束：`vendor/**` 只读；设计源可读可改（手写，不做生成物）。范围：`src/theme/` 的契约树、值、主题产出、排版 role、目录与默认值查询口；`src/styles/` 的 `slotsRecipe`；组件 / 布局 / 页面 / 示例的视觉（`*.css.ts`）。非目标：上游 `--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 的映射与复写（后置）。

## 现状事实

1. **契约树 193 个 leaf**：`color.scale` 72（6 色系 × `"1".."12"`）· `color.semantic` 58（`background` 30 / `content` 18 / `border` 10）· `typography` 22 · `space` 12 · `radius` 6 · `shadow` 5 · `motion` 6 · `focusRing` 3 · `opacity` 3 · `zIndex` 6。定位：`src/theme/tokens.ts` 的 `THEME_TOKEN_NAMES`。
2. **命名模型三段**：`color.scale.<色系>.<1..12>`（唯一分 light / dark 的层）· `color.semantic.<property>.<semantic>.<role>`（property ∈ background / content / border，semantic ∈ neutral / primary / accent / danger / warning / success / info，role ∈ default / hover / active / subtle / strong / disabled / on；中性省略 semantic、无歧义处省略 role）· 尺度域（typography / space / radius / shadow / motion / focusRing / opacity / zIndex）。
3. **12 步色阶按 Radix 语义**：1 app 底 / 2 弱化底 / 3 控件底 / 4 hover 底 / 5 active 底 / 6 弱边框 / 7 控件边框 / 8 强边框 / 9 solid / 10 solid hover / 11 弱文字 / 12 强文字；色系 ∈ {gray, accent, red, amber, green, violet}。**gray.12 两侧是主色**（浅 `#0f1115` ≈ 上游 `neutral-bluish-1000` / 深 `#f9fafb` = 上游 `neutral-bluish-50`）；**accent 是 business / link 蓝**（上游 `state-business-*` / `link` = deepseek-500 / 400），不是主色。
4. **值文件按层拆**：`src/theme/values/` 的 `color-scale.ts`（唯一用 `ThemeSides<T>`：light / dark 两套）、`color-semantic.ts`（单值，值只引用 `vars.color.scale.*`，例外是遮罩字面量与 `white`）、`typography.ts` / `space.ts` / `radius.ts` / `shadow.ts` / `motion.ts` / `focus-ring.ts` / `opacity.ts` / `z-index.ts`（单值）、`types.ts`（`ValueShapeOf<T>` / `ThemeSides<T>` / `ThemeMode`）、`index.ts`（`themeValuesOf(mode)`）。
5. **只有色阶分岔**：`themeValuesOf("light")` 与 `themeValuesOf("dark")` 逐 path 同构、只有 `color.scale.*` 的值不同；语义颜色与尺度域是同一份对象。
6. **主题产出**：`theme.css.ts` 两次 `createGlobalTheme`——`body`（浅）与 `body[data-ds-dark-theme]`（深，与 `ThemePresenter` 同一个属性）；写出的变量全是 `--zui-*`，没有上游别名。
7. **目录与默认值查询口**：`defaults.ts` 从契约树与值树派生 `THEME_TOKENS`（193 项：`name` / `path` / `group` / `type` / `default`，语义颜色的默认值展开成该配色的实际色值）与 `tokenDefaultOf(name, mode?)`；`ThemeTokenType` ∈ color / dimension / fontFamily / number / duration / easing / shadow。
8. **排版 role 是类名不是变量**：`text-styles.css.ts` 的 `textStyle` 八个 role（heading1 / heading2 / heading3 / title / body / label / caption / code），用 `vars.typography.*` 组合 `style()`，从 `./theme` 出口转出；不做 markdown 专用 role。
9. **组件样式是 recipe**：底座 `@vanilla-extract/recipes@0.5.7`（`recipe`）+ 自写 `slotsRecipe`（Panda `sva` 的最小等价，`src/styles/slots-recipe.ts`）；`slotsRecipe` 编译期把类名算成纯数据 `SlotsRecipeConfig`，运行时 `createSlotsRecipe(config)` 由 VE 的 `addRecipe` 序列化；`createSlotsRecipe` 从新出口 `@morlay/zephyr-ui/styles` 导出（`package.json` 的 `exports` 与 `publishConfig` 同写）。
10. **ui-sdk ↔ recipe 完全对应**：ui-sdk 的 `PartProps.className` 收 `(state) => string`（recipe 直接当 state 回调）；primitive 的 `slots`（落 `data-slot`）↔ `slotsRecipe.slots`；part `state` 字段 ↔ variants 键（boolean 变体写 `"true"` / `"false"`）；另加设计变体 `size` / `variant` / `tone` / `intent`。状态字段表：button `disabled` / `pending` / `error`，separator `orientation`，field `disabled` / `required` / `focused` / `invalid` / `valid` / `message`。
11. **三个样板**：`Separator.css.ts`（recipe，variants `orientation`）· `Field.css.ts`（`slotsRecipe`：slots `root` / `label` / `description` / `error`，variants `invalid`；控件外壳的错误边用钩子类 + `globalStyle` 的 `:has` 过渡）· `Button.extra.css.ts`（recipe：设计变体 `tone: danger` + ui-sdk state `disabled` / `pending`）。
12. **构建链 resolveId 修复**（`zephyr-dev/src/cordis-assets/vanilla-css.ts` 与 `devkit/src/build/vanilla-css.ts` 同形）：虚拟 `.css.ts` 模块里的裸导入（recipe 生成的 `@vanilla-extract/recipes/createRuntimeFn`）换回真实 importer 路径再解析（`skipSelf`）。
13. **与上游的关系**：配色参考上游关键色（色阶每档优先取上游对应关键色，其余按同色系亮度阶梯补齐），**不逐条对齐 / 不做 parity**；上游 `--dsw-*` 的运行时映射 / 复写后置（未做）。**主色 = 中性黑 / 白（M3 primary 口径），accent = business / link 蓝**：`background.primary.{default,hover,active}` + `content.onPrimary` 是主色（浅黑底白字 / 深白底黑字，对齐上游 `--dsw-alias-brand-primary` / `button-primary-fill` / `button-primary-hover` / `label-primary-foreground`）；`accent` 系（`content.link` / `linkHover` / `accent` / `onAccent`、`border.focus` / `accent`、`background.accent.*` / `selection`）是 business / link 蓝（对齐上游 `state-business-*` / `link`）。组件按角色选：主操作 / 选中 / 当前 / 指示器 → primary（上游 `brand-primary` / `button-primary`）；focus 环 / 输入框 focus 边框 / 链接 / business 信息高亮 → accent（上游 `state-business` / `link`；上游 `brand-primary-new-color` 虽带 brand 名但值是蓝，归 accent）。
14. **自有 `*.module.css` 归零**：`packages/zephyr/zephyr-ui/src` 与 `apps/ui-gallery/src` 没有自有 `*.module.css`；`src/css-modules.d.ts` 已删（本包不再消费 `*.module.css` 的类名映射）。判据：`recipes.spec.ts` 的归零判据（两个根：本包 `src/` 与预览 app 的 `src/`）。
15. **上游表全部重写**：`style-map.ts` 的 20 张表（15 张 `ui-primitives` 表 + 5 张业务包表 `ConversationRoot` / `AgentPresetSeat` / `QuestionComposer` / `ActivitySection` / `SidebarRoot`）的落点只有 `kind: "rewritten"`（整表重写进本包 `X.css.ts`）与 `kind: "na"`（不适用 + 理由）两种，组件 TSX 不再 import 上游 `*.module.css`；`kind: "own"` 分支无条目（保留给判据口径）。判据：`style-adaptation.spec.ts`。
16. **`--dsw-*` 清零**：全部 `.css.ts` 去注释后 `--dsw-*` 为零，判据白名单为空；字面量 `var(--*)` 只许 `--zui-*` 或登记的运行时变量（业务包 / ui-sdk 内联写的，逐名登记且必须真被用到，防过期）。
17. **共享样式**：浮层材质只有 `surface.css.ts` 一份（`surfaceRecipe` 设计变体 `size: md | compact` + `surfaceMaterialStyle`，`backdropFilter` 只在这里）；列表行档在 `Menu.css.ts`（`menuItemRecipe` / `menuListStyle` / `menuCheckStyle` / `menuLabelStyle`，被 Menubar / Select / Combobox / Autocomplete / Command / Listbox / TriggerMenu / Tree 复用）；可选中胶囊在 `pill.css.ts`（Toggle / ToggleGroup，原 `Toggle.extra` 并入）；`ToggleGroup.css.ts` 只写组的排版；原 `Menu.extra` 并入 `Menu.css.ts`。
18. **迁移规则（现状口径）**：颜色按 CSS 属性映射到 our semantic（背景 → `background.*`、文字 / 图标 → `content.*`、边框 → `border.*`），上游组件级 token 就近替代、不逐条 parity，不写颜色字面量（透明叠色用 `color-mix`）；尺度取整到 our 刻度（4px 基准 `space.*`、字号 / 行高 / 字重 `typography.*`、`radius.*`、`shadow.*`、`motion.*`、`focusRing.*`、`opacity.disabled`、`zIndex.*`）；允许字面量只有 `0` / 线宽 / 百分比 / `auto` / `transparent` / `currentColor` / `calc()` / `inherit` / 布局尺寸 / transform / 断点 / `corner-shape`；状态走 ui-sdk part state 的 recipe variants（`className={(state) => …}`）或 `selectors`（`:hover` 带 `@media (hover: hover)` + `:not(:disabled):not([aria-disabled='true'])` 挡板）。细节与判据见[本包如何写](../standards/HOW_TO_WRITE.md)。
19. **`src/ui` 面写 `var(--zui-*)` 字符串**：面矩阵与面入口判据让 `src/ui` 引不到 `src/theme` → `src/ui/**/*.css.ts` 不 `import vars`，变量名写成字符串；名字正确性由 `theme/__tests__/tokens.spec.ts` 的「本包 `.css.ts` 的每个 `--zui-*` 都在契约内、且无 `--dsw-*`」（含 ui 面字符串写法）兜底。
20. **VE `selectors` 只 target `&`**：后代 / 祖先选择器（含 `& > svg`）一律 `globalStyle`，锚点用 style 常量类名或 ui-sdk `data-slot`；非 csstype 属性（`-webkit-app-region`）与跨文件契约变量（`--dsh-*`）用 `vars: { … }` 写（`Frame.css.ts` / `PageLayout.css.ts`）。

## 设计与边界

1. **借鉴四家的模型**：Radix 的 12 步色阶（step 语义随模式稳定、模式只换色阶）· Adobe Spectrum 2 的 `{property}.{semantic}.{role}` 三元受控词表 · Park UI 的树形语义读写 · M3 的 `on-*` 前景与 state layer（`opacity.stateHover` / `stateActive`）。
2. **12 步色阶 + 语义单值**：语义值只引用色阶、不进 light / dark，深色由色阶在 `body[data-ds-dark-theme]` 作用域内自动跟随。理由：语义 token 的取值只有一处要写（不会漏另一侧），模式差异收在唯一那一层（`ThemeSides<T>` 在类型层把 light / dark 圈在色阶里）。
3. **受控词表**：token 名只能由 property / semantic / role 三张表各取一词拼出；禁词（上游词 `dsw` / `dsh` / `deepseek`、实现词 `darkmode` / `thin` / `inverted` / `lv1` / `lv2`、位置编号 `layer1` / `mask1`、色系名只在 `color.scale`）不出现。理由：新词要先扩词表，token 名就是一句可读的受控语言。
4. **参考配色、不逐条 parity**：上游 471 个变种只作配色来源与需求线索，不约束我们的语义集合（允许合并 / 替代）；`values/color-scale.ts` 的注释记来源，不做对齐断言。理由：上游层次太细，逐条对齐会把上游的偶然性写成我们的契约。
5. **分工规则**：组件（`src/components/**`、`src/ui/**`）的样式是 recipe / `slotsRecipe`（单 slot 用 `recipe`，多 part 用 `slotsRecipe`，有变体维度一律 recipe）；布局 / 页面 / 示例用 `style()` 常量，排版共享走 `textStyle`；不做 patterns / conditions DSL / `globalCss`（全局只有 theming 的 `createGlobalTheme`）。
6. **设计变体与状态变体分两层**：设计变体是我们的 props 词表（`size` / `variant` / `tone` / `intent`），状态变体是 ui-sdk state 字段名（不另起状态词表、不靠 `data-*` 选择器猜状态）；slots 名取 ui-sdk 的 slot 名。理由：状态由 ui-sdk 的 state 回调直接进 recipe，类型安全且不重复声明。
7. **视觉替代与取整（与上游不同处）**：上游表重写时不照搬的几处 ——
   - Frame 的 darwin vibrancy 叠层与 `--dsw-mask-blur` 模糊不搬（our 没有 vibrancy token；`mask-blur` 上游值为 `none`）。
   - Tooltip / HoverCard / Toast 的静态深色表面改走浮层语义（`background.raised` + `content.primary`；Tooltip 另补 0.5px `border.subtle`）。
   - Modal 的 `backdropBlur` prop 保留但不落视觉。
   - 间距 / 圆角逐级取整（6→8、10→12、22→24、radius 10→9 等）。
   - gallery 补上旧表缺失的 `blockStyle`（隐性缺陷修复）。
   - TriggerMenu 浮层无毛玻璃（浮层由 ui-sdk 自渲染、挂不上独立材质层：`background.raised` + `shadow.xl`，`backdropFilter` 只在 `surface.css.ts`）。

```mermaid
flowchart LR
  Contract[tokens.ts：THEME_TOKEN_NAMES + vars] --> Scale[values/color-scale.ts：light / dark]
  Contract --> Semantic[values/color-semantic.ts 与尺度域：单值]
  Scale --> Tree[values/index.ts：themeValuesOf(mode)]
  Semantic --> Tree
  Tree --> Css[theme.css.ts：body 浅 / body[data-ds-dark-theme] 深]
  Contract --> Defaults[defaults.ts：THEME_TOKENS / tokenDefaultOf]
  Tree --> Defaults
  Defaults --> Panel[theming 面板（预览 app）]
  Contract --> Recipes[组件 X.css.ts：recipe / slotsRecipe]
  UiSdk[ui-sdk 的 slots 与 state] --> Recipes
  Recipes --> Styles[components TSX：className={(state) => xRecipe(state)}]
```

1. **`src/theme/`** 拥有：契约树、值（色阶两侧 / 语义与尺度单值）、浅 / 深全局主题产出（`theme.css.ts`，注册一次在 UI 面出口 `src/ui/index.ts` 的副作用 import）、排版 role（`textStyle`）、token 目录与默认值查询口；不拥有：上游 token 表、非 token 规则（`focus.css` 等）、主题投影（`ThemePresenter`）、theming 面板；接缝：`@morlay/zephyr-ui/theme`。
2. **`src/styles/`** 拥有：`slotsRecipe` 与它的运行时重建 `createSlotsRecipe`（`addRecipe` 序列化的导入目标）；不拥有：token 值与具体组件视觉；接缝：`@morlay/zephyr-ui/styles`。
3. **组件 `X.css.ts`** 拥有：视觉与变体（设计变体 + ui-sdk state）；不拥有：token 值、状态判定（归 ui-sdk）；依赖方向：`→ vars`、`→ slotsRecipe`；接缝：导出的 `xRecipe`。

## 接口与契约

1. **`THEME_TOKEN_NAMES`**：契约树（193 leaf，leaf = our 变量名 `zui-<path kebab>`，唯一）。
2. **`vars` / `ThemeVars`**：`createGlobalThemeContract(THEME_TOKEN_NAMES, (value) => value ?? "")`——`vars.<语义 path>` = `var(--zui-<语义 path kebab>)`；从 `theme.css.ts` 转出（`@morlay/zephyr-ui/theme`），引入出口即求值两套全局主题。**装配面不用自己引这里**：`theme.css.ts` 已在 UI 面出口 `src/ui/index.ts`（`@morlay/zephyr-ui/ui`）的副作用 import 注册一次——装 `provideUi()`（含 `provideClientChain()`）的应用自动带上；只有不走 `provideUi()` 的手写装配才要 `import "@morlay/zephyr-ui/theme"` 一次。
3. **`themeValuesOf(mode)`**：`ThemeValueShape`（与契约树同构），`mode` ∈ light / dark；两棵树只有 `color.scale` 不同。
4. **`THEME_TOKENS`**：`ThemeToken[]`（193）——`{ name: "--zui-…", path, group, type, default?: { light, dark } }`；顺序 = 契约树的 path 顺序；每个 token 都有默认值。
5. **`tokenDefaultOf(name, mode?)`**：`--zui-…` → 该配色的默认值（`var(--zui-…)` 递归展开到字面值）；未知名字是 `undefined`。
6. **`textStyle`**：`{ heading1, heading2, heading3, title, body, label, caption, code }` → 类名（不是变量）；样式由 `vars.typography.*` 组成。
7. **`slotsRecipe(options)`**：`{ slots, base?, variants?, compoundVariants?, defaultVariants? }` → `(props?) => Record<slot, 类名>`；没样式的 slot 是空串；`createSlotsRecipe(config)` 是编译产物的运行时入口（出口不能改名 / 不能删）。
8. **出口**：`@morlay/zephyr-ui/theme`（`vars` / `ThemeVars` / `textStyle` / `THEME_TOKENS` / `tokenDefaultOf` 与类型）· `@morlay/zephyr-ui/styles`（`slotsRecipe` / `createSlotsRecipe` 与类型）。
9. **命名规则**：`zui-` 加每段 camelCase 转 kebab（`onAccent` → `on-accent`、`stateHover` → `state-hover`）——变量名只由我们的语义 path 决定。

契约变更：新增 `@morlay/zephyr-ui/theme` 的契约与 token 目录、`@morlay/zephyr-ui/styles` 的 recipe 出口；不改上游契约。

## 行为与边界

1. **主题样式注册一次在 UI 面出口**（`src/ui/index.ts` 的副作用 `import "../theme/theme.css.ts"`）：`theme.css.ts` 的 `createGlobalTheme` 是模块顶层语句，只有模块被求值才注入 `<style>`。所有装 `provideUi()`（含 `provideClientChain()`）的应用都引 `@morlay/zephyr-ui/ui`，所以都带上；不走 `provideUi()` 的手写装配要自己 `import "@morlay/zephyr-ui/theme"` 一次（与注册点同一个模块——同一张 `<style>` 按 `data-plugin-css` 去重，只注入一次）。注册点为什么不在 `ui/provide.ts`：`src/ui` 面不许跨面引 `src/theme`（面矩阵 / 面入口判据），而 `ui/index.ts` 是面出口（豁免跨面相对引用）；`ui/provide.ts` 文件头有指向它的注释。缺了它（`zephyr-custom` / `just custom dev` 的旧状态）：页面 `--zui-*` 全部未定义、组件 `.css.ts` 的 `var(--zui-*)` 取不到值，样式不完整。
2. 求值即产出两套全局主题：`body` 上色阶的浅色值与同一份语义 / 尺度值，`body[data-ds-dark-theme]` 上只有色阶换成深色值；写出的变量全是 `--zui-*`。
3. `body` inline 写 `--zui-<x>` 覆盖主题规则（theming 面板的覆盖层走 `ThemeClient.overrideTokens`，浅 / 深成对）。
4. 组件 TSX 用 `className={(state) => xRecipe(state)}`（state 直接进 recipe）；slots 的类落在对应 `data-slot` 元素上，不自己拼状态选择器。
5. 组件样式只读语义颜色（`vars.color.semantic.*`），不读 `vars.color.scale.*`（色阶只给语义层引用）。
6. 主题产出里没有上游变量名、没有生成标记（`@generated`）、没有 `THEME_COMPAT`。

## 验收与验证

1. `vars` 的每个 leaf 都是 `var(--zui-…)`；契约树 / 浅色值树 / 深色值树逐 path 同构；leaf = our 变量名且唯一。
2. 命名在词表内：语义 path 都在 `SEMANTIC_VOCABULARY` 里，禁词不出现，色系名只在 `color.scale`；色阶是 6 色系 × 12 步、两侧 key 一一对应。
3. 单值：两套值只有 `color.scale.*` 不同（`themeValuesOf("light").color.semantic === themeValuesOf("dark").color.semantic`）。
4. 语义值不写裸 hex / 裸 rgb，只引用色阶（遮罩与 `white` 是具名例外）。
5. 主题真的产成 CSS：`body` 与 `body[data-ds-dark-theme]` 各写一组 `--zui-*`，非色阶声明两块相同；主题样式里没有 `--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*`。
6. `THEME_TOKENS` 193 项、分组分布与契约树一致、每项都有 `type` 与浅 / 深默认值；`tokenDefaultOf` 按配色解析。
7. `textStyle` 八个 role 类名互不相同、样式由 `var(--zui-typography-*)` 组成。
8. `slotsRecipe` 返回每个 slot 一个类名（无样式的空串），设计变体与 ui-sdk state 共用 variants，`defaultVariants` 与 `compoundVariants` 生效，拼错变体在类型层红。
9. recipe ↔ ui-sdk：variants 键 ⊆ ui-sdk state 字段 ∪ 设计变体词表（字段表与 `@ui-sdk/core` 的 d.ts 对照，d.ts 变了在这里红）；`slotsRecipe` 的 slots ⊆ ui-sdk slot 名；primitive 登记表（`CSS_PRIMITIVE` / `CSS_TSX`）没有过期条目；组件 TSX 走 `className={(state) => …}` 且不 import 自有 `*.module.css`；本包 `src/` 与 `apps/ui-gallery/src/` 没有自有 `*.module.css`。
10. 组件 `.css.ts` 只用语义颜色、不写字面量（允许清单外）、不引用 `vars.color.scale.*`；`--dsw-*` 零出现（白名单为空，注释不算）；`var(--*)` 只走 `--zui-*` 或登记的运行时变量；本包 `.css.ts`（含 `src/ui` 面字符串写变量名的那几个）的每个 `--zui-*` 都在契约里；上游 20 张表的落点都是 `rewritten` 且落点文件在本包存在。
11. 预览 app 的 theming 面板列出 193 个 token、显示 `type` 与浅 / 深默认值、覆盖层写 `--zui-*`。
12. **主题注册点唯一且真生效**：本包生产源码触达 `theme/theme.css.ts` 的 import 恰好两条——`theme/index.ts`（转出 `vars`）与 `ui/index.ts`（副作用 import，注册一次）；干净模块图里 `import "@morlay/zephyr-ui/ui"` 后 head 里有那 1 张 theme `<style>`（`--zui-*` 浅 / 深两套都在，`getComputedStyle(document.body)` 读 `--zui-color-semantic-background-base` 得 `#fff`）；`zephyr-custom` 的真清单入口 `appClientProviders()` 同理。判据：`src/ui/__tests__/theme-registration.spec.ts`、`src/ui/__tests__/theme-registration.spec.dom.isolate.ts`、`apps/zephyr-custom/src/client/__tests__/theme-registration.spec.dom.isolate.ts`（改前红：`ui/index.ts` 的注册一撤，三条立刻红）。

## 取舍

1. **生成器 + `@generated` 契约 / 值树**：否掉——design system 是设计，要可读可改；上游映射后置，派生等映射回来再说。
2. **照搬上游的 token 体系（palette / component / elevation / hairline / scrollbar / material 那一批域）**：否掉——那是上游的层次与偶然性；我们的树按自己的语义造。
3. **light / dark 进语义值**：否掉——语义值写两份就会漏一侧；模式差异收在色阶，语义引用色阶即可跟随。
4. **component token 层（L2）**：否掉——语义层表达不了的组件差异才建，首版不做；组件差异写进 recipe 的变体。
5. **patterns / conditions DSL / globalCss（Panda 的原子与条件简写）**：否掉——状态由 ui-sdk 的 state 回调给，布局用 `style()` 常量；多一层 DSL 就多一份要学与要判的东西。
6. **上游 471 个 token 逐条复写 / 做 parity 对齐**：否掉——配色参考关键色即可，语义集合是我们的；逐条对齐把上游的变动变成我们的债。
7. **排版 role 也 token 化**：否掉——role 是类名组合（`textStyle`），用基础刻度 `vars.typography.*` 组装；markdown 专用 role 归 markdown 自己或按需再建。
8. **每个域都写浅 / 深两份值**：否掉——同值的域共享一份；两套值不同的只有色阶。

## 风险、已知限制与未决问题

1. **遗留：4 个上层包的 `*.module.css` 属别域未动**：`packages/agent/dsh-conversation`、`packages/agent/dsh-agent`、`packages/agent-ex/session-rdb`、`packages/agent-ex/notifications` 的自有 `*.module.css` 与上游 CSS Modules 复用照旧（含上游业务包的 `SidebarChat.module.css` / `ConversationRoot.module.css`），归各域 owner；构建链对 `.module.css` 的支持保留。
2. **遗留：`style-map` 的 `kind: "own"` 分支无条目**：组件目录已无自有 `*.module.css`，该分支保留给判据口径。
3. **遗留：TriggerMenu 浮层无毛玻璃**：浮层由 ui-sdk 自渲染、挂不上独立材质层，底色落 `background.raised` + `shadow.xl`；`backdropFilter` 只有 `surface.css.ts` 一份。
4. **已知限制：配色不逐条对齐上游**：语义解析后的颜色不保证与上游同名 token 同值；需要对齐时以上游关键色为准人工核对 `values/color-scale.ts`。
5. **未决：上游映射 / 复写的形态**：`--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 如何别名到 our vars（上游 8 张非 token 规则表当前仍加载）；由本包 owner 定。
