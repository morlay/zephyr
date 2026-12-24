import { configure, provide } from "@morlay/zephyr";
import { SubagentRegistryDefault } from "@morlay/dsh-agent";
import { SubagentSpawnInProcess } from "./spawn-in-process.service.ts";
import { SubagentForkInProcess } from "./fork-in-process.service.ts";
import { ToolSubagentControl } from "./subagent-control.tool.ts";
import { ToolSubagent } from "./subagent.tool.ts";
import { ToolSubagentFork } from "./subagent-fork.tool.ts";
import { SubagentModelSelectionSettings } from "./subagent-model-selection-settings.service.ts";

/**
 * **headless 子代理**：注册表 + 两种运行方式 + 三条工具行。
 *
 * 不含 `remote.subagents` 的 wire 端点——那是 `provideSubagentEndpoints()`（同住包根）。
 */
export const provideSubagent = provide(
  [
    SubagentRegistryDefault,
    SubagentModelSelectionSettings,
    SubagentSpawnInProcess,
    SubagentForkInProcess,
    ToolSubagentControl,
    ToolSubagent,
    ToolSubagentFork,
  ],
  // 配置走 `configure`（类型只在 patch 上推导）：两种运行方式各一个 provider 名、两条工具行各绑一个。
  [
    configure(SubagentSpawnInProcess, { providerName: "spawn" }),
    configure(SubagentForkInProcess, { providerName: "fork" }),
    configure(ToolSubagent, { provider: "spawn", toolName: "subagent" }),
    configure(ToolSubagentFork, { provider: "fork", toolName: "subagent_fork" }),
  ],
);
