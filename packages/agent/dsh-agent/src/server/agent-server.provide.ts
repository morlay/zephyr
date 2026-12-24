import { provide } from "@morlay/zephyr";
import { provideAgent } from "@morlay/dsh-agent";
import { AgentPresetsEndpointRow } from "./agent-presets.endpoint.ts";
import { McpManagerEndpointDefault } from "./mcp-manager.endpoint.ts";
import { LlmEndpointDefault } from "./llm.endpoint.ts";
import { WorkingDirectoryDefault } from "@morlay/dsh-agent";

/**
 * agent 的**唯一宿主入口**：骨架（`provideAgent()`）+ 三条线上行。
 *
 * 线上行：`llm/*` 的 wire 面、`agentPresets` 组的宿主行、工作目录行。三者的契约都在本包，
 * descriptor 由 framework 链的 `provideRemoteGroups()` 统一认领。
 *
 * 只要骨架（headless、不对外暴露 RPC）的装配用 `provideAgent()`；要换某个值用 feature：
 * `provideAgentServer(configure(WorkingDirectoryDefault, { defaultDirectory }))`。
 */
export const provideAgentServer = provide([
  ...provideAgent(),
  LlmEndpointDefault,
  AgentPresetsEndpointRow,
  McpManagerEndpointDefault,
  WorkingDirectoryDefault,
]);
