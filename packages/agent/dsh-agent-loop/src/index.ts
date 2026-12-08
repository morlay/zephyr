// agent 循环期的包根：本域的实现类（契约在 `@morlay/dsh-agent`）。
// **装配全在包根**：本包没有 `src/endpoint/`（`subagents` 的契约在 `dsh-agent`），所以没有 `server/` 那一面；
// `./server` 出口只是历史名字，等同包根（消费方按它取 `ToolExecutorNative`）。
export { provideAgentLoop } from "./agent-loop.provide.ts";
export { provideSubagent } from "./subagent.provide.ts";
// 带 `remote.subagents` 端点的组合：headless 那几行 + 端点实现行。
export { provideSubagentEndpoints } from "./subagent-endpoints.provide.ts";
// 三段细分装配行（检查点策略 / 工具输出 / 工具策略）只在包内被 `provideAgentLoop()` 组合，**不从这里转出**：
// 装配面要的是「一个整装入口」，把它拆成三行会让调用方按行拼、并记住先后（判据见根 AGENTS 的 provide* 精简）。
// 要单独换其中的一行，用 `provideAgentLoop(without(<实现类>))` 表达。

export * from "./agent-loop.service.ts";
export * from "./agent-session-events.service.ts";
export * from "./tool-executor.service.ts";
export * from "./checkpoint-policy.service.ts";
export * from "./spill-local.service.ts";
export * from "./spill-policy.service.ts";
export * from "./repeat-tool-reminder.service.ts";
export * from "./timeout-policy.service.ts";
export * from "./subagent.tool.ts";
export * from "./subagent-fork.tool.ts";
export * from "./subagent-control.tool.ts";
export * from "./fork-in-process.service.ts";
export * from "./spawn-in-process.service.ts";
