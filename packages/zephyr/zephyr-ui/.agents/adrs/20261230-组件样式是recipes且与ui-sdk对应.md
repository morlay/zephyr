# 决定：组件样式是 recipes（vanilla-extract），且与 ui-sdk 的 slots / state 一一对应

状态：已采纳（已落成）——组件（`src/components/**`、`src/ui/**`）的样式是 `X.css.ts` 里的 `recipe` / `slotsRecipe`（Panda CSS 风格），variants 分设计变体与 ui-sdk state 两层，slots 名取 ui-sdk 的 slot 名；本包 `src/` 与 `apps/ui-gallery/src/` 的自有 `*.module.css` 归零，上游 `ui-primitives` 与 5 张业务包样式表已全部重写进本包 `.css.ts`（不再 import 上游 `*.module.css`）。
背景：`@ui-sdk/core` 是 headless 的——primitive 定义 `slots`（元素落 `data-slot`）、part state 字段齐全，`PartProps.className` 收 `(state) => string`；组件样式要随状态变、要在 TSX 里一句把 state 传进样式、要在类型层挡拼错。约束：不引入原子 CSS 引擎与生成器、不造条件 DSL、上游 `*.module.css` 不复用（视觉重写进本包 `.css.ts`，token 换 our semantic）。

## 决定

组件样式一律是 vanilla-extract recipe：单 slot 用 `@vanilla-extract/recipes` 的 `recipe`，多 part 用 `@morlay/zephyr-ui/styles` 的 `slotsRecipe`（Panda `sva` 的最小等价：`slots` + `base` + `variants` + `compoundVariants` + `defaultVariants` → `(props?) => Record<slot, 类名>`）。

- **variants 两层**：设计变体是我们的 props 词表（`size` / `variant` / `tone` / `intent`）；状态变体是 ui-sdk 对应 primitive 的 part state 字段名（boolean 变体写 `"true"` / `"false"`）。不另起状态词表、不靠 `data-*` 选择器猜状态。
- **slots 名取 ui-sdk 的 slot 名**（`root` / `label` / `description` / `error` …）；`slotsRecipe.slots` ⊆ 该 primitive 的 slots。
- **TSX**：`className={(state) => xRecipe(state)}`（recipe 直接当 state 回调；多 slot 取 `fieldRecipe(state).label`）；不自己拼状态选择器、不 import 自有 `*.module.css`。
- **不是组件的样式不 recipe**：布局 / 页面 / 示例用 `style()` 常量（`vars.*` 组合），排版共享用 `textStyle`（八个 role 类名）；不做 patterns / conditions DSL / `globalCss` / `css()` 原子。
- **上游表已全部重写**：`style-map.ts` 的 20 张表（15 张 `ui-primitives` + 5 张业务包表）落点只有 `kind: "rewritten"`（整表重写进本包 `X.css.ts`）与 `kind: "na"`（不适用 + 理由），视觉写在本包 `X.css.ts`（token 换 our semantic、不写 `--dsw-*`）；组件 TSX 不再 import 上游 `*.module.css`。
- **`src/ui` 面写 `var(--zui-*)` 字符串**：面矩阵与面入口判据让 `src/ui` 引不到 `src/theme` → `src/ui/**/*.css.ts` 不 `import vars`，变量名写字符串；名字正确性由 `theme/__tests__/tokens.spec.ts` 的契约判据兜底（本包 `.css.ts` 的每个 `--zui-*` 都在契约内、且无 `--dsw-*`）。
- **VE `selectors` 只 target `&`**：后代 / 祖先选择器（含 `& > svg`）一律 `globalStyle`（锚点用 style 常量类名或 ui-sdk `data-slot`）；非 csstype 属性（`-webkit-app-region`）与跨文件契约变量（`--dsh-*`）用 `vars: { … }` 写。

## 考虑过的选项

1. **继续 CSS Modules + 手拼 `data-*` 选择器**：状态在样式里重复声明一遍，ui-sdk 新增 state 字段时样式静默不跟；拼错类名只在视觉上丢失。
2. **整套 Panda CSS**：原子 CSS、条件简写与代码生成器一并进来——第二套样式引擎与生成物，和「样式内联进 JS 的自包含产物」「设计源手写」冲突。
3. **自造以 props 驱动的原子样式**：运行时 props 组合爆炸，且与 vanilla-extract 的编译期类名重复造轮子。
4. **conditions / patterns DSL**：多一层要学与要判的东西；VE 原生 `selectors` 够用，状态交给 ui-sdk 的 state。

## 后果

- 状态由 ui-sdk 的 state 回调整体传进 recipe：类型安全、不重复声明；ui-sdk 的 state 字段表变了，判据会红。
- `slotsRecipe` 编译期算类名成纯数据 `SlotsRecipeConfig`，运行时 `createSlotsRecipe` 经 `addRecipe` 序列化——因此需要新出口 `@morlay/zephyr-ui/styles`，构建链 `resolveId` 对虚拟模块里的裸导入要换回真实 importer 路径。
- 自有 `*.module.css` 归零（本包 `src/` 与 `apps/ui-gallery/src/`）；`src/css-modules.d.ts` 随之删除（本包不再消费 `*.module.css` 的类名映射）。
- 上游表全部重写（不再 import 上游 `*.module.css`）的后果：token 不再经上游 `--dsw-*`、全读 our semantic（`--dsw-*` 判据白名单为空）；上游升版时不是「换一张表」，而是按 `style-map` 的落点与读样式源的判据逐条对数值（上游新增 / 改名状态选择器时覆盖判据变红）；`style-map` 的 `own` 分支无条目，落点类型是 `rewritten` / `na`。
- 变体命名与 ui-sdk 的 slots / state 绑死：换 ui-sdk 版本时要同步字段表，判据先把漂移挡在测试里。

## 判据

1. 每个组件 `X.css.ts` 的 variants 键 ⊆ ui-sdk 该 primitive 的 state 字段 ∪ 设计变体词表（`size` / `variant` / `tone` / `intent`）；`slotsRecipe` 的 slots ⊆ ui-sdk 该 primitive 的 slot 名。
2. 组件 TSX 的类名走 `className={(state) => …}`，不 import 自有 `*.module.css`；本包 `src/` 与 `apps/ui-gallery/src/` 没有自有 `*.module.css`（归零）。
3. `slotsRecipe` 的行为：每个 slot 一个类名（无样式的空串），设计变体与 state 共用 variants，`defaultVariants` 与 `compoundVariants` 生效，拼错变体在类型层红。
4. `*.css.ts` 只用语义颜色（不读 `vars.color.scale.*`）、不写字面量（允许清单外）、`--dsw-*` 零出现（注释不算）；`var(--*)` 只走 `--zui-*` 或登记的运行时变量。
