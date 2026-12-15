# @morlay/zephyr-ui

框架层的 **UI 机制与呈现**：插槽位置类与座位（`@Seat` / `@FactorySeat` / `@RootStandard`）、字典令牌、布局 / 主题 / 字典 / 快捷键 /
右键菜单 / 文件拖拽 / 响应式 / 右栏动作面的适配，以及上游官方组件的统一出口、布局原语与自有控件。
不拥有任何域的座位、数据与业务文案。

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

1. **`.`**：组件与机制：官方组件转出 + 布局原语 + 自有控件 + 装配函数（`provideUi`）+ UI 令牌契约面的转出与别名。
2. **`./client`**：与包根同源的浏览器面出口。
3. **`./contract`**：UI 令牌契约面（生成物 `*.contract.client.ts` + 手写适配面 `_internal/`）：
   插槽 / 布局 / 主题 / 字典 / 快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏 / 渲染器 / 配置表单 / 设置 schema。
4. **`./ui`**：机制面与生成物：位置类（`./ui/slots/`）、字典类（`./ui/locales/`）、`@Seat` / `@FactorySeat` / `@RootStandard` 所在的契约出口、`provideUi` 与各机制行。
5. **`./testing`**：测试入口（渲染 fixture 与最小装配的 `provideAbsentScope()`）。
6. **`./brand-font.css`**：品牌字体样式。

## 行为与渲染分层

首批控件 `Button` 分两层（照着[行为与渲染分层](./.agents/designs/20261214-行为与渲染分层.md)）：

1. **`src/client/behavior/`**：框架无关。交互状态、焦点顺序与 `aria-*` 来自 `@ui-sdk/core` 的 `button` primitive，收成「状态快照 + 属性 + 按下意图」三件；不 import react、不读写 DOM，用例在 node 环境跑。
2. **`src/client/render/`**：React 组件，只画 DOM 与 class；样式仍是本包的 CSS Modules + `--dsw-*` token（`Button.module.css`）。加载态（pending）由 behavior 从异步按下得出，render 只铺 `aria-busy` / `aria-disabled`。
3. **`src/client/controls/Button.tsx`**：对外 façade，props 形状不变（上游 Button 的 props + `tone`），转发给上面两层，调用方零改动。

依赖约定：

- `@ui-sdk/core` 是运行时依赖（`dependencies`），版本在 `pnpm-workspace.yaml` 的 catalog 钉死 `0.1.0-beta.25`（beta 线的状态机与 attrs 还在动，升版要走一次用例回归）。
- `@ui-sdk/react` **不是运行时依赖**，只作 render 层的对照物（`devDependencies`，出现在 `render/__tests__` 的参考用例里）。
- `@ui-sdk/*` 只出现在本包内：业务包继续只从 `@morlay/zephyr-ui` 取控件。判据：`rg -n '@ui-sdk/' packages apps --glob '!packages/zephyr/zephyr-ui/**'` 零命中。

## 兼容性与要求

1. `react` 是运行时依赖；上游 `@deepseek-ai/dsh-client-*` 是 peer，在产物里都是裸说明符。
2. 普通库，不是装配行：装配函数由装配层或 `@morlay/zephyr-app` 的 client 链写进 `providers`。

## 深入

- 行为与渲染分层、零消费者件的处置：[行为与渲染分层](./.agents/designs/20261214-行为与渲染分层.md)
- 插槽机制与 UI 令牌归属：[slots 与 UI 机制归 zephyr-ui](../.agents/designs/20261214-slots与ui机制归zephyr-ui.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
