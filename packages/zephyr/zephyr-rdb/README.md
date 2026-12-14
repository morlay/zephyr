# @morlay/zephyr-rdb

**通用库**：表定义驱动的关系库工具包——一份表定义同时算 DDL、算启动迁移、算类型化的表句柄；SQLite 与 PostgreSQL 共用一套代码，业务侧只拿到注入的 `Database`，不接触方言、连接或 SQL。

## 安装

```sh
pnpm add @morlay/zephyr-rdb
```

## 快速上手

```ts
import { column, defineTable, ensureSchema, eq, openDatabase, value } from "@morlay/zephyr-rdb";

const sessions = defineTable({
  name: "t_sessions",
  columns: {
    f_session_id: { type: "text", primaryKey: true },
    f_state: { type: "text", notNull: true, values: ["open", "closed"] },
    f_created_at: { type: "integer", notNull: true },
  },
});

const database = await openDatabase({ dialect: "sqlite", path: "./sessions.sqlite" });
await ensureSchema(database, [sessions]); // { statements, drift }
const table = database.table(sessions);
await table.insert({ f_session_id: "s1", f_state: "open", f_created_at: 1 });
const rows = table.select().where(eq(column("f_session_id"), value("s1")));
for await (const row of rows) console.log(row); // 读是迭代器
await database.close();
```

## 配置

1. **`dialect`** _`"sqlite" | "postgres"`_：SQLite 给 `path`（库文件），PostgreSQL 给 `connectionString` 与可选 `schema`（缺省 public）；驱动只有 `node:sqlite` 与 `pg`。
2. **`identity`** _`{ name, version }`_：库身份，打开即认领或校验。

## 对外入口

1. **`.`**：表定义、方言、片段、表达式（`E`）、表句柄、`Database`、迁移与重建。
2. **`./testing`**：同步 SQLite 句柄（`openSqliteHandle`）、临时 PG 库（`createPostgresTestDatabase`）。

## 行为与要求

1. **事务**：`database.transaction(fn)` 顶层按实例串行、嵌套走保存点；`Database.write` 与 `run` 同进程同库共用一条写队列。
2. **迁移只做增**：缺表建表、缺列补列、缺索引补索引；唯一约束改了列时按定义重建那张表；列类型 / 可空 / 默认值变化只报告（`drift`，`fix: "manual"`）。
3. **缺能力不降级**：`dialect.supports(capability)` 决定支持面，缺能力抛 `DbError("unsupported")`（`code: ZEPHYR_RDB_UNSUPPORTED`）。
4. **`raw(sql, params)` 是唯一逃生口**：其余都从表定义算出来；条件与值表达式（`E.eq` / `E.rowNumber` / `E.keysetAfter` …）见 `src/expr.ts` 的 JSDoc。

## 兼容性与要求

1. `node >= 24.11.0`（同步 SQLite API）；普通库，没有宿主半 / 浏览器半，也没有 `./server` / `./ui`。

## 深入

- 能力面与方言矩阵：[完整库设计](./.agents/designs/20261120-完整库设计.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
