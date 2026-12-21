# @morlay/dsh-storage

存储 hub 与 domain 契约：后端可换，消费方只认这一个面。

## 用法

- 导出：`Storage`（hub）与 `StorageDomain` 契约及默认实现（`StorageDefault` / `StorageDomainDefault`）；json 后端是包根的行 `StorageJsonDefault`。
- 装配函数：`provideStorage()`（hub 与 domain 两行，包根）；json 后端行直接进清单（换根就 `configure(StorageJsonDefault, { root })`）。本包不拥有装配清单。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
