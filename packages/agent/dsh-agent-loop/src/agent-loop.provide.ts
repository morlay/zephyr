import { provide } from "@morlay/zephyr";
import { AgentLoopDefault } from "./agent-loop.service.ts";
import { AgentSessionEvents } from "./agent-session-events.service.ts";
import { provideSessionCheckpointPolicy } from "./checkpoint-policy.provide.ts";
import { provideToolOutput } from "./tool-output.provide.ts";
import { provideToolPolicy } from "./tool-policy.provide.ts";
import { provideSubagent } from "./subagent.provide.ts";
// `subagents` 这一组的宿主实现行住 `dsh-agent`（契约也在那里）；并进本入口，装配面一行装全。
import { SubagentsEndpointDefault } from "@morlay/dsh-agent/server";
import { ToolExecutorNative } from "./tool-executor.service.ts";

/**
 * agent 的**循环期装配面**（本包唯一入口）：循环本体、执行器、检查点、输出与调用策略、子代理派生与
 * `remote.subagents` 的端点行。
 *
 * 与 `provideAgent()` 分开（最小装配原则）。执行器只有一个（上游 `setExecutor` 在根作用域互斥）：
 * 本部署选 PTC 时用 `provideAgentLoop(without(ToolExecutorNative))` 剔掉这一条。
 * @returns `(...features) => 条目清单`。
 */
export const provideAgentLoop = provide([
  // 上游 0.3.0 删掉了循环的声明式 `agents` 配置（`Config.agents?: never`）：这里只装循环本体，
  // 建 agent 一律走 `ctx.agents`（见 `agent-creation-registry` / `declarative-agent-config` 两份升级指南）。
  AgentLoopDefault,
  // 会话事件补发到 agent scope：上游的「注入不重发」判据靠它（见该文件头）。
  AgentSessionEvents,
  ToolExecutorNative,
  ...provideSessionCheckpointPolicy(),
  ...provideToolOutput(),
  ...provideToolPolicy(),
  ...provideSubagent(),
  // `remote.subagents` 的 wire 端点：headless 那几行之后才有得认领。
  SubagentsEndpointDefault,
]);
