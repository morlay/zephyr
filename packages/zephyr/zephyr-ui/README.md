# @morlay/zephyr-ui

框架层的 **UI 机制与呈现**：插槽位置类与座位（`@Seat` / `@FactorySeat` / `@RootStandard`）、字典令牌、布局 / 主题 / 字典 / 快捷键 /
右键菜单 / 文件拖拽 / 响应式 / 右栏动作面的适配，以及公共 UI 组件（行为走 `@ui-sdk/core`、视觉吃上游
`ui-primitives` 的 CSS Modules）、图标、布局原语。不拥有任何域的座位、数据与业务文案。

## 安装

```sh
pnpm add @morlay/zephyr-ui react
```

## 快速上手

装配层把装配函数展进 `providers`（本仓装配不经过上游 Loader，所以不写 `dsh.client`）：

```ts
import { provideUi } from "@morlay/zephyr-ui";

const providers = [
  // 配置表单的真实现在场（`@morlay/zephyr-app` 的 `SettingsHost` 或它的替身）
  ...provideUi(), // 全量：slots + 渲染器 + 机制行 + 字典令牌，要排在 UI 消费者之前
];
```

业务页面只组合控件与布局原语：

```tsx
import type { ReactNode } from "react";
import { Button, Row, Stack, Text } from "@morlay/zephyr-ui";

export function Toolbar(props: { onAdd: () => void }): ReactNode {
  return (
    <Row gap="sm" align="center">
      <Text tone="muted">允许的工具</Text>
      <Button variant="outline" onClick={props.onAdd}>
        添加
      </Button>
    </Row>
  );
}
```

## 对外入口

1. **`.`**：组件与机制：本包公共 UI 组件 + 图标 + 布局原语 + `uiSdk`（`@ui-sdk/core` 的原语与行为的转出）+ 装配函数（`provideUi`）+ UI 令牌契约面的转出与别名。
2. **`./client`**：与包根同源的浏览器面出口。
3. **`./contract`**：UI 令牌契约面（生成物 `*.contract.client.ts` + 手写适配面 `_internal/`）：
   插槽 / 布局 / 主题 / 字典 / 快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏 / 渲染器 / 配置表单 / 设置 schema。
4. **`./ui`**：机制面与生成物：位置类（`./ui/slots/`）、字典类（`./ui/locales/`）、`@Seat` / `@FactorySeat` / `@RootStandard` 所在的契约出口、`provideUi` 与各机制行。
5. **`./testing`**：测试入口（渲染 fixture 与最小装配的 `provideAbsentScope()`）。
6. **`./brand-font.css`**：品牌字体样式。

## 公共 UI 组件（行为 / 渲染分层）

公共 UI 组件全部住在本包（`src/components/`）：**行为与可访问性**来自 `@ui-sdk/core`（经 `@ui-sdk/react` 的
unstyled parts 绑定），**视觉**直接吃上游 `ui-primitives` 的 CSS Modules（`--dsw-*` token），本包只写差异
（`<Name>.extra.module.css`）；对外 props 形状与原来一致，业务调用点不用改。分层与取舍见
[行为与渲染分层](./.agents/designs/20261214-行为与渲染分层.md)。

- `components/`：`Button` / `IconButton` / `SeatButton` / `Input` / `MultilineField` / `Switch` / `SegmentedControl` /
  `Tag` / `Tooltip` / `Modal` / `Menu`（+ `MenuItemButton`）/ `Spinner` / `VisuallyHidden`；
- `icons/`：`Icon*` 图标（只引用主题维护的符号精灵 `<use href="#dsw-icon-…">`）；
- `behavior/`：框架无关的行为函数，用例在 node 环境跑：`relativeTime`、`menuRowsOf`（菜单条目的行落成）；
- `layouts/`：`Row` / `Stack` / `Text`（没有交互，不进分层）。

依赖约定：

- `@ui-sdk/core` 与 `@ui-sdk/react` 是运行时依赖（`dependencies`），版本在 `pnpm-workspace.yaml` 的 catalog 钉死
  `0.1.0-beta.25`（beta 线的状态机与 attrs 还在动，升版要走一次用例回归）。
- `@deepseek-ai/dsh-client-ui-primitives` 是 peer：**只用来取样式**（构建期把它的 `.module.css` 内联进产物），
  不再转出它的组件。
- `@ui-sdk/*` 只出现在本包内：业务包只从 `@morlay/zephyr-ui` 取控件与 `uiSdk`（`@ui-sdk/core` 的原语 / 行为转出），
  不直接依赖 ui-sdk、也不自己写 UI。判据：`rg -n '@ui-sdk/' packages apps --glob '!packages/zephyr/zephyr-ui/**'` 零命中。

## 兼容性与要求

1. `react` 是运行时依赖；上游 `@deepseek-ai/dsh-client-*` 是 peer，在产物里都是裸说明符。
2. 普通库，不是装配行：装配函数由装配层或 `@morlay/zephyr-app` 的 client 链写进 `providers`。

## 深入

- 行为与渲染分层、零消费者件的处置：[行为与渲染分层](./.agents/designs/20261214-行为与渲染分层.md)
- 插槽机制与 UI 令牌归属：[slots 与 UI 机制归 zephyr-ui](../.agents/designs/20261214-slots与ui机制归zephyr-ui.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
