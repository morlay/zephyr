# 存储（`dsh-storage`）

存储 hub 与 domain 怎么称呼：**本包是这两个词的定义者**，持久化实现方与 BFF 只引用（消费）。

## 术语

**存储 hub（storage hub）**：
后端可换的统一存储面：契约 `Storage` 把后端注册表与按形态装 facility 的入口收在一处，消费方只认这一个面；后端行挂在 hub 上，换后端不改消费方。见 [包的用法](../README.md)。

**domain（存储域）**：
在 hub 之上按 `DomainSpec` 打开的**命名存储域**（`StorageDomain` 契约）：域内是记录表与全局状态，写穿时发 `domain/changed`；一个域一个名字（如 `workspace`），调用方按名打开、按表读写。见 [包的用法](../README.md)。
