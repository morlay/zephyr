# packages/agent —— 上游 harness 的核心依赖层

这一层是**上游整 harness 应用的依赖本体**：把上游那整套能力装起来、接成契约。
判断一个东西属不属于这里只问一句：**它在 `vendor/deepseek-harness/` 里有出处吗？**
有 → 这里；没有 → 不属于这里。

## 去哪读

- 怎么写：[本层如何写](./.agents/standards/HOW_TO_WRITE.md)；怎么验证：[本层如何验证](./.agents/standards/HOW_TO_VERIFY.md)。
- 为什么这样分层：[能力层](./.agents/designs/20261113-能力层.md)（三类包、契约面与真接缝）· [包内的面](./.agents/designs/20261028-包内子域拆分与注册抽象.md)。
- 上游包归谁：[上游依赖的 owner 拓扑](./.agents/designs/20261109-上游依赖的owner拓扑.md)；装配形态：[上游基础装配](./.agents/designs/20261113-上游基础装配.md)。
- 词与定义权：[会话数据面的术语](./dsh-session/.agents/GLOSSARY.md) · [定义权地图](../../.agents/GLOSSARY-MAP.md)。
- 记录格式与 home 规则：[仓库根规则](../../AGENTS.md)、[记录与文档格式](../../.agents/standards/RECORD_FORMAT.md)，这里不重复。

## 谁负责

本目录下每个包一个域能力（包门面见各自的 README），域 owner 就是本文件。
跨域发现的问题报给那一层的 owner，不在这里改。

## 红线

1. **严禁直接扩展。** 这一层不新增能力：不加新方法、不加新字段、不加新事件、不加新契约成员。
   要加东西时先回答：**上游有没有？** 没有就别加在这一层。
2. **这一层只是适配。** 允许的事只有三类：形状转换（上游类型 → 契约形状，且必须无损）、
   接线（把上游能力接到注入面 / 装配面）、名字对齐（契约名、服务名、wire 名与上游一致，不是另取）。
3. **不改变上游的行为。** 不许「顺手优化」，不许在这里修上游的 bug，不许加超集语义：
   上游没给 cwd 我们就不给，不补默认值。上游有 bug 时要么包一层（并记债），要么等上游改。
4. **业务 UI 不写样式。** 只组合 `@morlay/zephyr-ui` 的组件 / 原语；确需布局细节写同目录 `*.css.ts`（our vars）；禁 `*.module.css` / 裸 `*.css` / 内联 `style=` / `--dsw-*` / 未登记的 `--dsh-*`：`just audit` 的「业务 UI 不写样式」必须 ✓（[写法](./.agents/standards/HOW_TO_WRITE.md)）。

```mermaid
flowchart LR
  ASM[装配层 apps/*] --> AGENT[packages/agent/*]
  AGENT --> FW[框架层 @morlay/zephyr*]
  AGENT --> UP[vendor/deepseek-harness]
  EXT[扩展层 packages/agent-ex/*] -.只认契约.-> AGENT
```

## 判据

1. **出处**：每个抽象类、每个对外契约都要能指出它在 `vendor/deepseek-harness/` 里的出处。

```sh
rg -n 'abstract class \w+' packages/agent -g '*.ts'   # 逐个核：类名、方法名在上游有没有
```

2. **依赖方向**：只向下依赖框架层；层内互引只走各包的出口面（`/contract`、`/server`、`/endpoint`），
   不引扩展层 / bundle 层 / 装配层。面之间允许的组合由 `just audit` 的面边界矩阵判。

```sh
just audit   # 面边界 · 上游包唯一化 · 值面
```

3. **行为不变**：每一处【上游没有的分支】（默认值、兜底、额外校验、跳过条件）都必须在记录里说出
   「为什么必须有」并有一条用例钉住它。写不出记录也写不出用例的分支 = 它就是把行为改了。
   这是「记录 + 用例」，不是「注释」：注释会漂，漂了不会红（[注释与记录的分工](../../.agents/standards/HOW_TO_WRITE.md)）。

## 记录

`adrs/` / `designs/` / `debts/` / `standards/` 在 [`./.agents/`](./.agents/)。设计目录见[本层设计目录](./.agents/CONTENTS.md)。
