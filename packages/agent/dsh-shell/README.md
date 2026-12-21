# @morlay/dsh-shell

shell 面：子进程运行时（`@morlay/dsh-subprocess`）、shell 环境注册表与执行器契约——要起进程的能力都从这里走。

## 用法

- 导出：`Shell` / `ShellEnv` 契约（`./contract`），默认实现 `ShellEnvDefault` 与 `TerminalDefault`（`TerminalEndpoint` 的宿主实现）。
- 装配：`provideShellServer()`（`./server`：`ShellEnvDefault` + `TerminalDefault`；只要环境注册表用 `without(TerminalDefault)`）与 `provideShellUi()`（`./ui`）。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
