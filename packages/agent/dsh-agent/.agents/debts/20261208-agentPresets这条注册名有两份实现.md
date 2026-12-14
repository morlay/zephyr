# `agentPresets` 的实现比上游契约退化（同名的第二份实现）

状态：未销账——契约已由生成器产出（`AgentPresets`），`AgentPresetsStub` extends 它；退化在**语义**：读文档 / 注册 / 重装那几条按「本部署只有一份固定行清单」裁过。
位置：`packages/agent/dsh-agent/src/agent-presets.stub.ts`（`AgentPresetsStub`）与生成物 `packages/agent/dsh-agent/src/contract/agent-presets.contract.ts`。

## 一、事实

上游 `@deepseek-ai/dsh-agent-preset-registry` 的 `AgentPresetRegistry` 是「注册 preset 的那一份」，整套挂在 cordis `loader` 上：preset 是一棵条目树，registry 靠 `loader` 装载 / 卸载行。
本仓的装配面是清单（`provide([...])`），没有 Loader 那一层，所以 `AgentPresetsStub` 只实现「一份固定行清单」这一档：
`select` 与 `acquireScope` 这类需要选择面 / 作用域句柄的成员显式抛或回空句柄，`readDocument` / `compositionInventory` 一类读文档的成员给的是缺省值。

它必须存在的理由：上游 `assertPresetApplicable` 只在 `requested === undefined || ctx.get('agentPresets') !== undefined` 时放行，
而浏览器半创建会话总会带 `DEFAULT_PRESET`（`session-mode` 的 `"ptc"`）——部署没有这条注册名就直接 `agent-preset/conflict`。

## 二、为什么现在不换上游那一份

换它要先把 Loader 那一层搬进装配面；而「本部署要不要多 preset 选择面」这个决定还没做（它是产品决定，不是装配细节）。
在此之前补齐语义只有两条路：造假值，或把 Loader 拖进来——两者都改变上游行为，本域红线 3 不许。
为什么这份实现最终不该留在这里（它属于扩展形态），见[适配层里自实现的最小 roster](../../../.agents/debts/20261122-适配层里自实现的最小roster.md)。

## 三、销账条件

满足任一条即可销账：

1. **本部署接受 preset 选择面**：把 stub 换成上游 `AgentPresetRegistry` 的适配行（`fromCordis`），Loader 那一层随之上线；
2. **确认本部署永远只有一份固定行清单**：把退化成员按「没有作用域覆盖」的语义补齐并写进 `agent-presets.stub.ts` 的头注，契约由生成器继续接管。

动手时同步核两处读法：`session-controller` 的 `assertPresetApplicable` 仍按「这条注册名存在」判定；浏览器 roster 面（remote 方法 `agentPresets/list`）读的是 `remoteExportList`。
