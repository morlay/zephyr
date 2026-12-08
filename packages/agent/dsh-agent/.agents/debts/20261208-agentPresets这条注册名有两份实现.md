# `agentPresets` 这条注册名有两份实现（stub 与上游差六个成员）

状态：未销账——本仓 `@Injectable({ name: "agentPresets" })` 是裁剪版实现，上游那个服务的成员面比它多 6 个；
生成器的 `noContract` 把这条服务的契约生成关掉了
范围：`packages/agent/dsh-agent/src/agent-presets.stub.ts` 与 `devpackages/contract-generator/src/domains.ts` 里 `agentPresets` 那一条
非目标：补齐实现（那是实现面的活）；端点面 `agentPresets` 的转发（不受本条影响）
关联：[契约名与上游名不一致](./20261208-契约名与上游名不一致.md) · [生成器的分域映射](../../../../../devpackages/contract-generator/src/domains.ts)

## 一、事实

上游 `@deepseek-ai/dsh-agent-preset-registry` 有一条 Context 服务 `agentPresets → AgentPresetRegistry`（17 个公开成员），
`hasRemoteFace` 为真。本仓同一个注册名上已经有实现——`agent-presets.stub.ts` 的 `AgentPresetsStub`，11 个成员。

| 差在哪 | 成员 |
| --- | --- |
| stub 有（11） | `defaultId` `list` `remoteExportList` `serviceFor` `presetForSession` `resolve` `mount` `select` `composedPreset` `composeFrom` `acquireScope` |
| 上游还有、stub 没有（6） | `config` `register` `inspectCompositions` `readDocument` `recompose` `compositionInventory` |

两份实现在同一个注册名上：契约面若生成一个 17 成员的同名服务，那条注册名会被两个类各声明一次。
所以 `domains.ts` 里 `noContract: ["agentPresets"]`，本轮不产它的契约。

## 二、为什么现在不补那 6 个成员

**先要搞清 stub 为什么只留 11 个**。它的头注写着：本部署的行清单是**固定装配**，
没有多 preset 选择面，「不引上游 `agent-preset-registry`（它整套靠 `loader` 按 preset 装载 cordis 条目，我们没有 Loader 那一层）」。
那 6 个里至少有 3 个（`readDocument` / `inspectCompositions` / `compositionInventory`）是**读 preset 文档与组合清单**的，
属于 Loader 那一层的形态；补上去要么造假值，要么把 Loader 拖进来——两者都改变行为，红线③ 不许。

代价还不在这一层：`AgentPresetsStub` 是**装配面的提供者**，它的成员集会经 `provideAgent()` 传到装配清单；
补齐要先有「本部署到底要不要 preset 选择面」这个决定。本轮是契约面迁移，不含这个决定。

## 三、销账条件

满足任一条即可销账：

1. **本部署接受 preset 选择面**：把 stub 换成上游 `AgentPresetRegistry` 的适配行（`fromCordis`），同时删掉 `noContract` 那条——
   前提是 Loader 那一层随之上线；
2. **确认本部署永远只有一份固定行清单**：把那 6 个成员按「没有作用域覆盖」的语义补齐（`readDocument` 等返回文档缺省），
   并把理由写进 `agent-presets.stub.ts` 的头注；补齐后删 `noContract`，契约由生成器接管。

两条路都会让 `domains.ts` 里那一行消失。动手时同步核：`session-controller` 的 `assertPresetApplicable` 仍按「这条注册名存在」判定，
以及浏览器 roster 面（remote 方法 `agentPresets/list`）读的还是 `remoteExportList`。
