# @morlay/zephyr-ui

对话 UI 与设置页共用的**基础面**：上游官方组件的统一出口（`Button` / `Menu` / `Input` / `Modal` / `Switch` / `SettingsForm` / 图标 …）、
布局原语（`Stack` / `Row` / `Text`）、自有控件（字段行 / 可搜索选择器 / 标签输入 / 图标按钮 …），以及按 schema 生成配置页的模型与组件。

## 安装

```sh
pnpm add @morlay/zephyr-ui react react-dom
```

## 快速上手

```tsx
import { SettingsFieldRow, TagInput } from "@morlay/zephyr-ui";

<SettingsFieldRow label="允许的工具" hint="留空 = 不限制" divider layout="inline">
  <TagInput value={tools} onChange={setTools} label="允许的工具" />
</SettingsFieldRow>;
```

按 schema 生成的配置页：插件侧只标 `.volatile()`，页面由 `SchemaFormController`（一行 schema → 页面读数与动作）+ `SchemaForm` 画出来。

```ts
export const Config = z.object({ maxDepth: z.number().step(1).min(0).default(1).volatile() });
```

## 配置

1. **`.volatile()`**：标成可编辑字段，页面才会渲染它；`.default(...)` 给缺省值。
2. **`schemaFormHintsOf(ctx)`**：按名读提示面，补候选键 / 候选值 / 字段文案。
3. **`apply(ctx)`**：装上提示面、字典与字段槽 Factory，幂等，由消费方调用一次。

## 对外入口

1. **`.`**：浏览器组件库：官方组件转出 + 布局原语 + 控件 + 设置表单原语 + schema 表单面 + 引用渲染。
2. **`./client`**：与包根同源的浏览器面出口。
3. **`./testing`**：测试入口（渲染 fixture 等）。
4. **`./brand-font.css`**：品牌字体样式。

## 兼容性与要求

1. `react` / `react-dom` 与上游 `@deepseek-ai/dsh-client-*` 是 peer，在产物里都是裸说明符。
2. 普通库，不是装配行：`apply` 由内联它的那一行在 `onInit` 里调。

## 深入

- schema 表单与字段槽的机制：[按 schema 自动生成行配置表单与字段槽注入](./.agents/designs/20260924-schema自动生成行配置表单与字段槽注入.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
