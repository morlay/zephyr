# `terminal` 端点要的 `RemoteStream` 是上游同名不同义

状态：**已知未销账**——上游同名不同义，本仓在不造类型的前提下无解。
位置：`packages/agent/dsh-shell/src/endpoint/terminal.endpoint.ts` 的 `attach`（`RemoteStream<TerminalFrame, TerminalInput>`）。

**现象**

两个上游包里各有一个 `RemoteStream`：`@deepseek-ai/dsh-api-gateway/client` 的是**单**参数，`@deepseek-ai/dsh-typert-protocol` 的是**双**参数——本仓的签名要的是后者。
本仓把这两个上游都归 `@morlay/zephyr-app` 承载 ⇒ **一个名字两个定义**，承载者出口给不出唯一答案：生成器把说明符写成 `@morlay/zephyr-app/contract`，那边没转出这个歧义名 → TS2305。

**三条试过的死路（别再试）**

想让它退回 `Parameters<X["attach"]>` 包裹形态，需要上游那个 Remote 的**类型**，三条路都撞：

1. `import type { TerminalRemote } from "…/remote"` —— TS2614，它是 default export；
2. `import type TerminalRemote from "…/remote"` —— TS2749，default 是**值**不是类型；
3. `InstanceType<(typeof import("…/remote"))["default"]>` —— TS2344，`<包>/remote` 的 default 导出是插件对象不是类。

**为什么不改域表**

把这两个上游包的承载拆开、或给这个类型指定唯一出处，能让这一条消失；但为一条歧义改域划分表，以后每个歧义都要改一次表——而那张表是「哪个上游面由谁承载」的唯一事实源。

**销账条件**

下列任一成立即销账：

1. 上游把两个 `RemoteStream` 之一改名（名字唯一就自动走承载者出口）；
2. 本仓拆掉 `zephyr-app` 对这两个上游包的合并承载（各自有 owner，出口就唯一了）；
3. 端点面有了可用的「上游 Remote 类型」来源（比如上游给 `<包>/remote` 补一个命名导出）。

销账后重跑生成器，`attach` 会自动回到抄原文形态。
