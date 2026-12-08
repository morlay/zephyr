# `@deepseek-ai/cordis` 没导出 `ClientContext`

状态：**已知未销账**——上游那个入口确实没有这个名字
范围：`packages/agent/dsh-command/src/contract/command-ui-runtime.contract.client.ts` 的 `ClientContext` import
非目标：`@deepseek-ai/cordis` 的其它名字（`Context` 等正常）
关联：[契约生成器](../../../../../devpackages/contract-generator/src/generate.ts) 的 `exportsTypeFromSpecifier`

## 一、现象

`command-ui-runtime` 的契约签名引用 `ClientContext`，生成器把它解析成 `@deepseek-ai/cordis`，
而那个包的入口没有导出这个名字（它属于别的包的类）→ TS2305。

## 二、这条债暴露的通用口子（已修，留作记录）

`exportsTypeFromSpecifier` 原先**只看 vendor 清单**：包不在清单里就 `return true`（放过）。
一个判据的**豁免路径就是它的盲区**——`@deepseek-ai/cordis` 是外部 npm 包、永远不在清单里，
于是它的说明符从来没被验过。已改成：不在清单时从 hoist 后的 `node_modules/<pkg>` 读 `package.json` 照验。

修完之后这条仍然红，因为**上游确实没给**——那属于外部债，不是判据问题。

## 三、什么时候该重开

1. 上游把 `ClientContext` 从 cordis 入口转出；
2. 或本仓确认它该从另一个包/子路径取（那时改的是 `subpathOfType` 的解析规则，不是这条债）。
