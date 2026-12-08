# `terminal` 端点要的 `RemoteStream` 是上游同名不同义

状态：**已知未销账**——上游同名不同义，本仓在不造类型的前提下无解
范围：`packages/agent/dsh-shell/src/endpoint/terminal.endpoint.ts` 的 `attach` 方法（`RemoteStream<TerminalFrame, TerminalInput>`）
非目标：`RemoteStreamHandle`（那个名字唯一，已走承载者出口，正常）
关联：[契约生成器](../../../../../devpackages/contract-generator/src/generate.ts) 的说明符解析（`subpathOfType` / 端点面的承载者换算）

## 一、现象

```
@deepseek-ai/dsh-api-gateway/client    RemoteStream   **单**参数
@deepseek-ai/dsh-typert-protocol       RemoteStream   **双**参数   ← dsh-shell 的签名要的是这个
```

本仓把这两个上游都归 `@morlay/zephyr-app` 承载 ⇒ **一个名字两个定义**，承载者出口给不出唯一答案。
生成器把说明符写成 `@morlay/zephyr-app/contract`，而那边没转出这个歧义名 → TS2305。

## 二、三条试过的死路（**别再试**）

想让它退回 `Parameters<X["attach"]>` 包裹形态，需要上游那个 Remote 的**类型**。三条路都撞：

```
import type { TerminalRemote } from "…/remote"                       TS2614  它是 default export
import type TerminalRemote from "…/remote"                           TS2749  default 是**值**不是类型
type Upstream = InstanceType<(typeof import("…/remote"))["default"]>  TS2344  default 是**插件对象**不是类
```

第三条是 lead 建议过的写法（类型位置的动态导入，不产生运行期边）——**方向对，但这个包不适用**：
`<包>/remote` 的 default 导出是插件对象，`InstanceType` 过不了约束。

## 三、为什么不改 `DOMAINS`

把 `@deepseek-ai/dsh-api-gateway` / `@deepseek-ai/dsh-typert-protocol` 的承载拆开、或给这个类型指定唯一出处，
能让这一条消失。但**为一条歧义去改域划分表，以后每个歧义都要改一次表**——成本高于收益，
而且域表是「哪个上游面由谁承载」的唯一事实源，为特例改动会削弱它。

## 四、什么时候该重开

1. 上游把两个 `RemoteStream` 之一改名（那时名字唯一，自动走承载者出口，这条债消失）；
2. 本仓拆掉 `zephyr-app` 对这两个上游包的合并承载（各自有 owner，出口就唯一了）；
3. 端点面有了可用的「上游 Remote 类型」来源（比如上游给 `<包>/remote` 补一个命名导出）。

销账后要看的一处：`terminal.endpoint.ts` 的 `attach` 会自动回到抄原文形态（重跑生成器即可），
本文件可以删。
