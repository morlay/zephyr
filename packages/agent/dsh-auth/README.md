# @morlay/dsh-auth

只有 API Key 的凭证与授权两行：给 LLM 与工具调用一个可判定的凭据来源，不接平台账号。

## 用法

- 导出：`Authorization` 契约与 `AuthorizationDefault`；`Credentials` 的契约在框架层 `@morlay/zephyr-app`，本包出它的默认实现 `CredentialsDefault`。
- 装配函数：`provideAuth()`（`./server`）。本包不拥有装配清单。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
