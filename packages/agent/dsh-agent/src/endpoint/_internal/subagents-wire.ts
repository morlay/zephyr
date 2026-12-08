// `subagents` 组的 **wire 词汇别名**：宿主实现与 spec 按这些名字取形状，名字是本仓的叫法。
//
// 为什么住这里：生成器只投影端点类本身，不产「别名 + 转出」这一层——它产出的
// `subagents.endpoint.ts` 直接用上游 `control-types` 的名字。而本仓消费方（`server/subagents.endpoint.ts`、
// `dsh-agent-loop` 的 spec）读的是 `SubagentPromptValue` 这类**语义名**（`…Value` = wire 上的裸返回值，
// 与 `…Request` 成对），改名要连消费方与 wire 文档一起动，所以别名留在这里。
//
// 形状一律 `import type`（运行期零边）：端点面两端共用，值引上游会把宿主拖进浏览器闭包。
import type * as SubagentWire from "@deepseek-ai/dsh-subagent/src/control-types.ts";

/** `subagents/prompt` 的请求（上游 `SubagentPromptRequest`，wire 形参名 `request`）。 */
export type SubagentPromptRequest = SubagentWire.SubagentPromptRequest;

/** `subagents/prompt` 的回执（上游 `SubagentPromptReceipt`）。 */
export type SubagentPromptValue = SubagentWire.SubagentPromptReceipt;

/** `subagents/interruptByUser` 的回执（上游 `SubagentInterruptReceipt`）。 */
export type SubagentInterruptByUserValue = SubagentWire.SubagentInterruptReceipt;

/** `subagents/selectModelByUser` 的请求（上游 `SubagentSelectModelRequest`）。 */
export type SubagentSelectModelByUserRequest = SubagentWire.SubagentSelectModelRequest;

/** `subagents/selectModelByUser` 的回执（上游 `SubagentSelectModelReceipt`：已确认落盘的选型）。 */
export type SubagentSelectModelByUserValue = SubagentWire.SubagentSelectModelReceipt;
