# `@deepseek-ai/cordis` 没导出 `ClientContext`

状态：**已知未销账**——生成器把上游的**别名**当名字写出，而那个说明符只有原名
范围：`packages/agent/dsh-command/src/contract/command-ui.contract.client.ts` 的 `ClientContext` import
非目标：`@deepseek-ai/cordis` 的其它名字（`Context` 等正常）
关联：[契约生成器](../../../../../devpackages/contract-generator/src/generate.ts) 的 `exportsTypeFromSpecifier`

## 一、现象

`command-ui` 的契约签名引用 `ClientContext`，生成器写成
`import type { ClientContext } from "@deepseek-ai/cordis"`，而那个包的入口没有导出这个名字 → TS2305。

**真身是别名不是导出**：上游 `@deepseek-ai/dsh-client-ui-commands/src/client/contract.ts:7` 写的是
`import type { Context as ClientContext } from '@deepseek-ai/cordis'`——`ClientContext` 是**那个文件里的
别名**，cordis 只有 `Context`。所以缺的那一步是「别名 import 映射回原名」（写 `Context`，或用
`import("<m>").Context` 限定），不是「上游没给」。

## 二、这条债暴露的通用口子（已修，留作记录）

`exportsTypeFromSpecifier` 原先**只看 vendor 清单**：包不在清单里就 `return true`（放过）。
一个判据的**豁免路径就是它的盲区**——`@deepseek-ai/cordis` 是外部 npm 包、永远不在清单里，
于是它的说明符从来没被验过。已改成：不在清单时从 hoist 后的 `node_modules/<pkg>` 读 `package.json` 照验。

修完之后这条仍然红：这次不是判据缺，是**名字解析**缺一步（见上一节），仍然落在生成器里。

## 三、什么时候该重开

1. 上游把 `ClientContext` 从 cordis 入口转出；
2. 或生成器补上「别名 import → 原名」的那一步（那时改的是 `subpathOfType` / 名字解析的规则，不是这条债）。
