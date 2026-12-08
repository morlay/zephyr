// command 的**宿主半**（`@morlay/dsh-command/server`）：
//   `CommandEndpointDefault` 实现 `endpoint/` 的组契约并注册到 wire；
//   `RegistryCatalog` / `RegistryRunner` 是同进程直连注册表的端口实现（单机模式、集成测试）。
export { CommandEndpointDefault } from "./commands.endpoint.ts";
export { RegistryCatalog } from "./registry-catalog.ts";
export { RegistryRunner } from "./registry-runner.ts";
export { provideCommand } from "./command.provide.ts";

// 上游词汇（`CommandDescriptor` / `CommandInvocation` / `CommandResult` …）**不在这里转出**：
// 它们的 home 是上游自己（`@deepseek-ai/dsh-commands` 的包根与 `/types`），要用的地方直接引那一处。
