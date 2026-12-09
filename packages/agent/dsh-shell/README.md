# @morlay/dsh-shell

shell 面：子进程运行时（`@morlay/dsh-subprocess`）、shell 环境注册表与执行器契约——要起进程的能力都从这里走。

## 用法

- 导出：`Shell` / `ShellEnv` 契约（`./contract`）与默认实现 `ShellEnvDefault`。
- 装配：`provideShell` / `provideTerminal`（`./server`）与 `provideShellUi`（`./ui`）。

## 设计

包内子域怎么分、契约与行各放哪，见[包内子域拆分与注册抽象](../.agents/designs/20261028-包内子域拆分与注册抽象.md)。
