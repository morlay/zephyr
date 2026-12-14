# @morlay/dsh-session-persistence

会话落盘：让会话在进程之外可恢复。

## 用法

- 导出：`SessionPersistence` 契约与 `SessionPersistenceDefault`。
- 装配：`provideSessionPersistence`（默认清单只有落盘实现；落盘根来自 `AppEnv.dataDir`）。

```ts
bootstrapApplication({ providers: [...provideSessionPersistence()] });
```

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
