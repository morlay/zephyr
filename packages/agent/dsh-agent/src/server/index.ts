// agent 的**宿主半**（`@morlay/dsh-agent/server`）：wire 端点实现 + 装配函数。
//
// **默认实现在包根**（root）：这里只放"要装到线上"的东西——端点实现与 `provideXxx`。
// 这样测试能分层：headless（root + 契约）→ headless + server → + ui。
export { LlmEndpointDefault } from "./llm.endpoint.ts";
// `subagents` 组的宿主实现：契约（`../endpoint/subagents.endpoint.ts`）与它同在本包，
// 端点实现因此与本组的契约同处（`server/` 只放 `extends <Xxx>Endpoint` 的那一类）。
export { SubagentsEndpointDefault } from "./subagents.endpoint.ts";
// `agentPresets` 组的宿主行 + 它的装配函数：契约（`../endpoint/agent-presets.endpoint.ts`）与它同在本包。
export { AgentPresetsEndpointRow } from "./agent-presets.endpoint.ts";
// 装配面只认一个入口（`provideAgentServer`）；三条线上行的类仍出口（用例按类剔除 / 最小装配）。
export { provideAgentServer } from "./agent-server.provide.ts";

// 上游 llm 的**值面**：`LlmAdapter`（适配基类）、`MessageId` / `ToolCallId`（品牌铸造函数）。
// 放宿主半而不是包根：它们的运行时依赖 `createRequire`，浏览器侧不该加载。
// `ToolCallId` 的值面 home 在契约面（`contract/_internal/tool-call-id.contract.ts`：同签名自声明，
// 两端共用）；这一行保留上游铸造器给宿主侧既有导入，与契约面那份同形同签名（品牌铸造是恒等）。
export { LlmAdapter, MessageId, ToolCallId } from "@deepseek-ai/dsh-llm";

// 上游 subagent 的公开词（契约与端点都从这里取）。
export type { SubagentPromptRequest, SubagentPromptRequestId } from "@deepseek-ai/dsh-subagent";
export type SubagentRuntime = InstanceType<typeof import("@deepseek-ai/dsh-subagent").default>;
