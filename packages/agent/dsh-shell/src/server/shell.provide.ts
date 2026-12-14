import { provide } from "@morlay/zephyr";
import { ShellEnvDefault } from "@morlay/dsh-shell";
import { TerminalDefault } from "./terminal.service.ts";

/**
 * shell 的**唯一装配入口**（宿主半）：环境注册表 + 宿主终端。
 *
 * **不带 subprocess**：那是独立域（`@morlay/dsh-subprocess` 的 `provideSubprocess()`）。
 *
 * 两行的顺序**不靠清单**：`TerminalDefault` 的上游 `TerminalController` 有 `static inject`
 * （`subprocess` / `sandboxPolicy` / `workingDirectory` / `typert`），`fromCordis` 把它记在实例上，
 * 装配器据此把它们排进拓扑（`kUpstreamInjects`）。只要部署装了那些提供者，本入口放哪一段都成立。
 *
 * 只要环境注册表（不装终端）用 `without(TerminalDefault)`。
 */
export const provideShellServer = provide([ShellEnvDefault, TerminalDefault]);
