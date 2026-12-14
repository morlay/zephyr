# @morlay/dsh-compaction

上下文压缩：判定何时压、压成什么形状，并附 `/compact` 命令入口。

## 用法

- 导出：`Compaction` 契约与 `CompactionBasic` 行。
- 装配：`provideCompactionBasic`（压缩本身）与 `provideCommandCompact`（命令入口），都在包根。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
