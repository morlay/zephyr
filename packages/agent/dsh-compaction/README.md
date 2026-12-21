# @morlay/dsh-compaction

上下文压缩：判定何时压、压成什么形状，并附 `/compact` 命令入口。

## 用法

- 导出：`Compaction` 契约与四条行（`CompactionBasic` 压缩、`ImageOffload` 图片外置、`ToolResultPrunerDefault` 工具结果裁剪、`CommandCompact` 的 `/compact` 命令）。
- 装配：`provideCompaction()`（一份清单装四条行；要剔某条用 `without(实现类)`），在包根。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
