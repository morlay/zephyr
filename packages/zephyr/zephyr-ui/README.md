# @morlay/zephyr-ui

框架层的 **UI 机制与呈现**：插槽位置类与座位（`@Seat` / `@FactorySeat` / `@RootStandard`）、字典令牌，布局 / 主题 / 字典 /
快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏动作面的适配，公共 UI 组件（行为走 `@ui-sdk/core`、视觉是本包 `*.css.ts` 的 recipes——上游 `ui-primitives`
的表已全部重写进来、不再 import 上游 CSS Modules）、图标与布局原语。不拥有任何域的座位、数据与业务文案。

## 安装

```sh
pnpm add @morlay/zephyr-ui react
```

## 快速上手

装配层把装配函数展进 `providers`（本仓装配不经过上游 Loader，所以不写 `dsh.client`）；
`ConfigForms`（`@morlay/zephyr-app` 的 `SettingsHost` 或它的替身）要排在它前面：

```ts
import { provideUi } from "@morlay/zephyr-ui";

const providers = [...provideUi()]; // 全量：slots + 渲染器 + 机制行 + 字典令牌
```

业务页面只组合控件与布局原语：`<Row gap="sm"><Text tone="muted">允许的工具</Text><Button variant="outline" onClick={onAdd}>添加</Button></Row>`。

## 对外入口

1. **`.`**：公共 UI 组件 + 图标 + 布局原语 + `uiSdk`（`@ui-sdk/core` 的原语与行为转出）+ `relativeTime`。
2. **`./ui`**：机制面与生成物——位置类（`./ui/slots/`）、字典类（`./ui/locales/`）、`provideUi`、运行期注册口与各机制行（含它的实现类，供 `configure` / `without`）。
3. **`./contract`**：UI 令牌契约面（生成物 `*.contract.client.ts` + 手写适配面 `_internal/`）：插槽位置类与座位基类及装饰器（`SlotPosition` / `SlotSeat` / `@Slot` / `@Seat` / `@FactorySeat` / `@RootStandard` / `@SlotScope`）、字典命名空间（`@LocaleNamespace`）、布局 / 主题 / 字典 / 快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏 / 渲染器 / 配置表单 / 设置 schema。
4. **`./client`**：与包根同源的浏览器面出口。
5. **`./testing`**：测试入口：`test` / `describe` / `expect`（`test` 带自动收尾）与显式测试夹具 `provideAbsentScope()`（生产装配靠机制层的渲染兜底，用不到它）。
6. **`./theme`**：主题契约——`vars`（our 语义 path → `var(--zui-<path kebab>)` 的契约；从 `theme.css.ts` 转出，引入即求值浅 / 深两套全局主题）、排版 role `textStyle`，以及 token 目录 `THEME_TOKENS` 与默认值查询口 `tokenDefaultOf`（浅 / 深默认值）；**`./theme/tokens`** 是同一份 `vars` 契约的无副作用出口（业务 `.css.ts` 取它：不会把全局主题一并编进产物）。
7. **`./styles`**：样式出口——`slotsRecipe`（多 slot recipe，Panda `sva` 的最小等价）与 `createSlotsRecipe`（编译产物的运行时导入目标）。

## 公共 UI 组件

组件住 `src/components/`：控件、列表 / 分组 / 表单、图标（`lucide-react`，见下）与布局原语（`layouts/` 的 `Row` / `Stack` / `Text`）；**清单看包根的导出**（`src/components/components/index.ts` 的 barrel，由包根显式转出）。

- **行为与可访问性**来自 `@ui-sdk/core`（后几件走元素自身：`ChoiceGroup` 的 `button` + `role`、`Fieldset` 的 `fieldset` + `legend`、`ListRow` 的静态行头）。
- **视觉**：全部是 `X.css.ts`（vanilla-extract 的 `recipe` / `slotsRecipe` / `style()` 常量，token 走 `@morlay/zephyr-ui/theme` 的 `vars`，变体对应 ui-sdk 的 slots 与 state）；有上游同名件的 20 张表（15 张 `ui-primitives` + 5 张业务包表）已全部重写进来（`style-map.ts` 落点 `rewritten`，不 import 上游 `*.module.css`，`--dsw-*` 清零），共享的浮层材质只有 `surface.css.ts` 一份、列表行档在 `Menu.css.ts`。组件示例就近住组件旁的 `__examples__/`（不发布；跨目录引用走包名 `@morlay/zephyr-ui`）。
- **图标就是 `lucide-react` 的组件**（`import { Search } from "lucide-react"`）：打包链的图标内联插件（`zephyr-dev` / `devkit` 的 `icon-inline.ts`）按用到的符号把它展开成同文件内的定义——dev 不产生逐图标请求、build 不出现 lucide 整包模块；**新增图标只需 import**，调用点显式 `size` / `strokeWidth={1.5}` / `aria-hidden="true"`；lucide 的 ISC 声明在 `src/components/icons/LICENSE-lucide.txt`。`behavior/` 是框架无关的行为函数、`layouts/` 是 `Row` / `Stack` / `Text`（`Stack fill` 只占满不滚，滚动交给里面的 `Stack scroll`）。`behavior/` 是框架无关的行为函数、`layouts/` 是 `Row` / `Stack` / `Text`（`Stack fill` 只占满不滚，滚动交给里面的 `Stack scroll`）。
- **依赖约定**：`@ui-sdk/core` / `@ui-sdk/react` 是运行时依赖，版本在 `pnpm-workspace.yaml` 的 catalog 钉死（beta 线的状态机与 attrs 还在动，升版要走一次用例回归）；`@deepseek-ai/dsh-client-ui-primitives` 是 peer，本包只从它取**类型**（`src/contract/file-drag.contract.client.ts` 的 `FileDragActions`），不再取样式、也不转出它的组件；`@ui-sdk/*` 只出现在本包内，业务包不直接依赖它、也不自己写 UI。

## 预览

组件陈列与主题预览用[预览 app 的门面](../../../apps/ui-gallery/README.md)（`apps/ui-gallery`，自带三页陈列）：`just gallery dev` 起开发形态（`/` 场景 showcase、`/components` 组件目录、`/components/{name}` 组件详情 + theming 侧边栏），`just gallery build` 打一份可分发应用。
主题是我们自己的 design system，手写在 `src/theme/`（契约树 193 个 token、只有色阶分浅 / 深的单值语义、两套全局主题的产出、排版 role 与 recipes 的样式出口）；组件视觉已全在 `*.css.ts`（读 `--zui-*`，`--dsw-*` 清零），上游 8 张非 token 规则表仍随主题行加载；上游 `--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 到 our vars 的映射 / 复写是后续阶段（未做）。

## 兼容性与要求

1. `react` 是运行时依赖；上游 `@deepseek-ai/dsh-client-*` 是 peer，在产物里都是裸说明符。
2. 普通库，不是装配行：装配函数由装配层或 `@morlay/zephyr-app` 的 client 链写进 `providers`。

## 深入

- 分层与取舍：[行为与渲染分层](./.agents/designs/20261214-行为与渲染分层.md)。
- 插槽与令牌归属：[插槽与 UI 机制](../.agents/designs/20261214-插槽与UI机制.md)。
- 维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
