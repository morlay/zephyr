# @morlay/dsh-session

会话的**数据面**：存储、投影、查询、token 计量的契约与默认实现，外加 `session/*` 的两端契约与测试支撑。
`./ui` 面只有端点的客户端形态：会话界面不属本包。

## 用法

- 契约（`@Injectable() abstract class`）：`SessionData` / `SessionProjections` /
   `SessionQuery` / `SessionSearch` / `SessionProjectionCache` / `TokenMeter`；实现在同目录的 `*Default`。
  持久化的契约与实现**不在本包**：用 `@morlay/dsh-session-persistence`。
- 装配（宿主半，`./server`）：`provideSession` / `provideSessionProjection` /
   `provideSessionProjectionCache` / `provideSessionQuerySqlite` / `provideSessionSearchSqlite` / `provideTokenMeter` /
  `provideSessionsHost`。
- 两端契约（`./endpoint`）：`SessionId` 等身份与 `session/*` 的 wire 形状。
- 测试支撑（`./testing`）：造日志的 fixtures、`runCoordinatorContract`、`createSessionContext`。

```ts
bootstrapApplication({ providers: [...provideSession(), ...provideSessionProjection()] });
```

## 边界

- **`./ui` 面只有端点的客户端形态**（`session.endpoint.client.ts`）：数据面不持有会话界面的实现。

## 维护

维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
