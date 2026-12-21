# 决定：UI 机制与插槽归 zephyr-ui，zephyr-app 只剩 client 能力

状态：已采纳——机制与契约在 `zephyr-ui`（装配入口 `provideUi`），`zephyr-app` 的 `./ui` 只剩 client 能力，`zephyr-ui` 不依赖 `zephyr-app`。
背景：UI 机制与 client 能力同住 `zephyr-app` 时，插槽、主题、字典没有独立的家；「ui 层不设计 ui/ux」只有在渲染与插槽机制整件搬走后才成立。

## 决定

UI 机制与呈现（slots / renderer / slot 装饰器 / view / layout / theme / locale / shortcuts / context-menu / file-drag / responsive / sidebar-right / tabs）与 UI 令牌契约归 `@morlay/zephyr-ui`；`zephyr-app` 的 `./ui` 出口只留 client 能力（出口名不变），依赖只有 `zephyr-app → zephyr-ui` 一条边。机制、位置与契约见[插槽与 UI 机制](../designs/20261214-插槽与UI机制.md)。

## 考虑过的选项

1. **只迁 slots 与 renderer**：否——`layout` / `theme` 这些 UI 装配仍留在 `zephyr-app`，与「ui 层不设计 ui/ux」只达一半。
2. **契约留在 `zephyr-app`**：否——UI 包的契约住在 client 能力包里，`ui` 目录一删就没人 provide 那些令牌；一个能力只有一个 owner。
3. **写成 `dsh.client` 独立行**：否——本仓装配不经过上游 Loader，行字段没有消费者；`zephyr-ui` 仍是库加装配函数（`provideUi()` 一族清单由装配层写进 providers）。
4. **保留旧出口做过渡**：否——同一能力两个 import 路径，判据与文档都要写两遍；UI 引用一次改指 `zephyr-ui`。
5. **零消费者的件先留着**：否——它们会干扰行为与渲染分层的接缝，也会挡住「这一件到底谁在用」的判断。
6. **禁「往别人的接口里合并成员」靠文档约束**：否——能机械检查的规则做成 lint 规则（`zephyr-types/no-module-augmentation`），仓内现有四类写法一并清零；`declare module "*.module.css"` 这类通配模块声明不在禁列。

## 后果

1. `zephyr-ui` 的 `dependencies` 里没有 `zephyr-app`，层方向不再成环。
2. UI 令牌契约的 owner 由 `@morlay/zephyr-app` 改成 `@morlay/zephyr-ui`；所有 `@morlay/zephyr-app/contract` 的 UI 面引用与 `apps/*` 的装配清单跟着改。
3. 仓内没人用的出口与实现一并删掉，清单见 `zephyr-ui` 的分层设计。
4. 插槽类型面以显式 props 接口声明、不用接口合并：见[插槽类型面自建不用接口合并](./20261214-插槽类型面自建不用接口合并.md)。

## 判据

1. 依赖方向不再成环（`zephyr-ui` 不 import `zephyr-app`）：`just audit` 的层方向判据。
2. 机制只住一处：`zephyr-app` 里没有 `Slots` / `installScope` / `createSlotRenderer`。
3. 没有接口合并：`just lint` 的 `zephyr-types/no-module-augmentation`。
4. `provideUi()` 排在消费者之前时装配起得来。
5. 装配清单的 UI 面引用都指 `zephyr-ui`：`apps/*` 里没有从 `@morlay/zephyr-app/contract` 取 UI 令牌。
