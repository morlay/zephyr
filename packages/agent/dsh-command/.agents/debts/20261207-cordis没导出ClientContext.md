# `@deepseek-ai/cordis` 没导出 `ClientContext`

状态：**已知未销账**——生成器把上游的**别名**当名字写出，而那个说明符只有原名。
位置：`packages/agent/dsh-command/src/contract/command-ui.contract.client.ts` 的 `ClientContext` import。

## 一、现象

`command-ui` 的契约签名引用 `ClientContext`，生成器写成 `import type { ClientContext } from "@deepseek-ai/cordis"`，而那个包的入口没有导出这个名字 → TS2305。
**真身是别名不是导出**：上游 `@deepseek-ai/dsh-client-ui-commands/src/client/contract.ts` 写的是 `import type { Context as ClientContext } from '@deepseek-ai/cordis'`——`ClientContext` 是**那个文件里的别名**，cordis 只有 `Context`。
缺的那一步是「别名 import 映射回原名」（写 `Context`，或用 `import("<m>").Context` 限定），不是「上游没给」。

## 二、这条债暴露的口子（判据侧已补，名字解析仍未补）

`exportsTypeFromSpecifier` 曾**只看 vendor 清单**：包不在清单里就 `return true`（放过）——一个判据的**豁免路径就是它的盲区**，`@deepseek-ai/cordis` 是外部 npm 包、永远不在清单里，于是它的说明符从来没被验过。
现在不在清单时从 hoist 后的 `node_modules/<pkg>` 读 `package.json` 照验。补完之后这条仍然红：不是判据缺，是**名字解析**缺一步，仍然落在生成器里。

## 三、销账条件

1. 上游把 `ClientContext` 从 cordis 入口转出；
2. 或生成器补上「别名 import → 原名」的那一步（那时改的是 `subpathOfType` / 名字解析的规则，不是这条债）。
