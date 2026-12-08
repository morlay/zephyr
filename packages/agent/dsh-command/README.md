# @morlay/dsh-command

命令注册表与斜杠命令的两半：谁能登记一条命令、模型与用户怎么触发它，各有各的面。

## 用法

- 导出：契约 `Commands`（`ctx.commands`）/ `CommandUiClient` 与两个端口 `CommandCatalog` / `CommandRunner`、
  `CommandContribution` 与 `@Command()` 装饰器，都在 `@morlay/dsh-command/contract`；wire 契约在
  `@morlay/dsh-command/endpoint`。上游词汇（`CommandDescriptor` / `CommandExecution` …）直接引
  `@deepseek-ai/dsh-commands` 的包根与 `/types`。
- 装配函数：宿主半 `provideCommand()`（`./server`）、浏览器半 `provideCommandUi()`（`./ui`）。本包不拥有装配清单。

## 设计

包内子域怎么分、契约与行各放哪，见[包内子域拆分与注册抽象](../.agents/designs/20261028-包内子域拆分与注册抽象.md)。
