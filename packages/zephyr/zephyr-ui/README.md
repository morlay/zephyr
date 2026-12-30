# @morlay/zephyr-ui

框架层的 **UI 机制与呈现**：插槽位置类与座位（`@Seat` / `@FactorySeat` / `@RootStandard`）、字典令牌，布局 / 主题 / 字典 /
快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏动作面的适配，公共 UI 组件（行为走 `@ui-sdk/core`、视觉吃上游 `ui-primitives`
的 CSS Modules）、图标与布局原语。不拥有任何域的座位、数据与业务文案。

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
6. **`./theme`**：主题契约——`vars`（语义 path → 上游 cssvar 的引用契约，变量名与上游 `--dsw-*` / `--dsh-*` / `--ds-*` 逐字一致；从 `theme.css.ts` 转出，引入即求值两套全局主题）、`theme.css.ts` 的浅 / 深两套全局主题，以及默认值查询口 `THEME_TOKEN_DEFAULTS` / `tokenDefaultOf`。
7. **`./brand-font.css`**：品牌字体样式。

## 公共 UI 组件

组件住 `src/components/`：控件、列表 / 分组 / 表单、图标（`icons/`）与布局原语（`layouts/` 的 `Row` / `Stack` / `Text`）；**清单看包根的导出**（`src/components/components/index.ts` 的 barrel，由包根显式转出）。

- **行为与可访问性**来自 `@ui-sdk/core`（后几件走元素自身：`ChoiceGroup` 的 `button` + `role`、`Fieldset` 的 `fieldset` + `legend`、`ListRow` 的静态行头）。
- **视觉**：有上游同名件 → 直接吃上游 `ui-primitives` 的 CSS Modules（`--dsw-*` token），本包只写差异（`<Name>.extra.module.css`）；自写件 → `X.css.ts`（vanilla-extract，token 走 `@morlay/zephyr-ui/theme` 的 `vars`）。组件示例就近住组件旁的 `__examples__/`（不发布；跨目录引用走包名 `@morlay/zephyr-ui`）。
- `icons/` 是图标、`behavior/` 是框架无关的行为函数、`layouts/` 是 `Row` / `Stack` / `Text`（`Stack fill` 只占满不滚，滚动交给里面的 `Stack scroll`）。
- **依赖约定**：`@ui-sdk/core` / `@ui-sdk/react` 是运行时依赖，版本在 `pnpm-workspace.yaml` 的 catalog 钉死（beta 线的状态机与 attrs 还在动，升版要走一次用例回归）；`@deepseek-ai/dsh-client-ui-primitives` 是 peer，**只用来取样式**（构建期把它的 `.module.css` 内联进产物），不转出它的组件；`@ui-sdk/*` 只出现在本包内，业务包不直接依赖它、也不自己写 UI。

## 预览

组件陈列与主题预览用[预览 app 的门面](../../../apps/ui-gallery/README.md)（`apps/ui-gallery`，自带三页陈列）：`just gallery dev` 起开发形态（`/` 场景 showcase、`/components` 组件目录、`/components/{name}` 组件详情 + theming 侧边栏），`just gallery build` 打一份可分发应用。
主题契约生成物（`src/theme/tokens.generated.ts`）在仓库根重跑：`pnpm exec node devpackages/theme-generator/src/cli.ts`。

## 兼容性与要求

1. `react` 是运行时依赖；上游 `@deepseek-ai/dsh-client-*` 是 peer，在产物里都是裸说明符。
2. 普通库，不是装配行：装配函数由装配层或 `@morlay/zephyr-app` 的 client 链写进 `providers`。

## 深入

- 分层与取舍：[行为与渲染分层](./.agents/designs/20261214-行为与渲染分层.md)。
- 插槽与令牌归属：[插槽与 UI 机制](../.agents/designs/20261214-插槽与UI机制.md)。
- 维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
