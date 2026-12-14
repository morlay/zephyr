# @morlay/dsh-fs

文件系统契约（`FileSystem`）本身，让工具与沙箱共用一个读写面。

## 用法

- 导出：`Fs` 契约（入口 `./contract`）；`FsError` / `FsVersion` 与默认实现 `LocalFileSystem`（转发上游 `@deepseek-ai/dsh-fs-local`）随包根出。
- 本包没有装配函数：契约与实现都在本包，装配清单不属本包。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
