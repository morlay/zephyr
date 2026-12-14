// shell 的**宿主半**：一个装配入口（`provideShellServer`）。
export { provideShellServer } from "./shell.provide.ts";
// 宿主行的实现类也出口：只要环境行的装配（或 `without(TerminalDefault)` 这类剔除）按类指名。
export { TerminalDefault } from "./terminal.service.ts";
