// 终端（上游实验 `@deepseek-ai/dsh-experimental-terminal-bundle`）的**宿主半**装配出口：三条行。
import { provide } from "@morlay/zephyr";
import { TerminalPanelDefault } from "./terminal-panel.service.ts";
import { TerminalRegistryDefault } from "./terminal-registry.service.ts";
import { TerminalToolDefault } from "./terminal-tool.service.ts";

/**
 * 装终端的宿主半：持久终端注册表、侧栏终端后端（含用户终端的两个只读工具）、六个 PTY 工具。
 *
 * 三行之间的依赖（上游 `inject` 里的 `terminals` / `terminalController` / `sandboxPolicy` / `tools` /
 * `systemPrompt` / `workingDirectory`）由装配器按 `kUpstreamInjects` 排拓扑，清单顺序只是同层基准。
 * 浏览器半（右栏终端标签「终端」）归 `@morlay/dsh-shell/ui` 的 `SidebarTerminalSlots`：
 * 缺它就只有工具、看不到终端。
 * @returns provider 清单。
 */
export const provideTerminal = provide([
  TerminalRegistryDefault,
  TerminalPanelDefault,
  TerminalToolDefault,
]);

export { TerminalPanelDefault } from "./terminal-panel.service.ts";
export { TerminalRegistryDefault } from "./terminal-registry.service.ts";
export { TerminalToolDefault } from "./terminal-tool.service.ts";
