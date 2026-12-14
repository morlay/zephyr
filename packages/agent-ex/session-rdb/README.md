# @morlay/session-rdb

会话的 RDB 落盘：官方 jsonl 那份的第二个实现，同一套数据面上提供就地编辑（编辑 / 撤回 / 重试）、
分叉与对话管理。宿主半在 `./server`，浏览器半在 `./ui`。

## 安装

1. `pnpm add @morlay/session-rdb`。
2. sqlite 走内置；postgres 要一个可连的库。浏览器半要 `react`、`zod` 与两个 `dsh-client-ui-*` peer。

## 快速上手

```ts
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { SessionPersistenceRdb, type RdbConfig } from "@morlay/session-rdb";
import { provideBetterSession } from "@morlay/session-rdb/server";

const config: RdbConfig = { type: "sqlite" }; // 或 { type: "postgres", connectionString }
await bootstrapApplication({
  providers: [...provideBetterSession(configure(SessionPersistenceRdb, config))],
});
```

浏览器半：`provideBetterSessionUi()`（`./ui`）装消息动作（编辑 / 重试）与对话管理页；
用量统计端点另装 `provideSessionBalance()`（`./server`）。

## 配置

- **`type`** _`"sqlite"` | `"postgres"`_：二选一，决定下面哪些键可写。
- **`path`** _string_：sqlite 文件；省略时落到 `<dataDir>/sessions/sessions.sqlite`。
- **`journalMode`** _string_：sqlite 日志模式；缺省 `wal`。
- **`busyTimeout`** _number_：sqlite 等锁超时；缺省 `5000` 毫秒。
- **`connectionString`** _string_：postgres 连接串（`type: "postgres"` 时必填）。
- **`schema`** _string_：postgres 的 schema；缺省 `public`，DDL / DML / 迁移账本都用它，不看连接串的 `search_path`。
- **`attachmentRetentionDays`** _number_：附件回收的保留期，缺省 7 天。
- **`preparedSessionCacheSize`** _number_：冷会话观察缓存条数，缺省 1。

## 出口

- **`.`** _包根_：契约与默认实现（`SessionPersistenceRdb` / `SessionDerivedStateRdb`）。
- **`./contract`**：契约面，进程内端口与各面共用的形状；面内引用一律走它。
- **`./endpoint`**：remote 契约（`sessionAdmin` / `sessionEdit`）、两端共用的类型、切点与配平算法。
- **`./server`**：宿主面装配（`provideBetterSession` / `provideSessionBalance`）与端点实现。
- **`./ui`**：浏览器面的装配（`provideBetterSessionUi`）与实现。
- **`./testing`**：测试夹具（真 `Session`、落库形状的断言助手、wire 助手）。

端点每个方法的请求与返回见 `src/endpoint/session-admin.endpoint.ts` 与 `src/endpoint/session-edit.endpoint.ts` 的 JSDoc。

## 兼容性与要求

1. 与官方 jsonl 实现是同一个令牌的两份实现：同一条数据面上只装一个。
2. 上游版本：`node -p "require('./package.json').engines.dsh"` 给出的范围必须满足。

## 链接

- 维护者看[扩展层规则](../AGENTS.md)；词表、设计、决策与债在[本包记录树](./.agents/)。
- 许可：[MIT](../../../LICENSE)。
