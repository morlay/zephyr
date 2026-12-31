# 会话持久化

把会话落盘从官方 JSONL 换成 RDB（缺省 sqlite，可换 postgres），并在同一套数据面上补上分支与就地编辑。

## 带来什么

- 会话（事件、投影、查询与搜索）落在 RDB 里，缺省落在 `<DSH_HOME>/sessions/sessions.sqlite`。
- 消息动作与会话管理页：编辑、撤回、重试、分叉（fork）。
- 替换官方的 JSONL 落盘、json KV 后端、sqlite 查询与搜索、投影缓存与存储域后端。

## 怎么用

启用即用：缺省就是 sqlite。

换后端改本 profile 的 `cordis.patch.yml` 里 `better-session` 行的 `config`；覆盖是整体替换、不深合并，两种方言各自写全：

- sqlite：`type: sqlite`，可选 `path` / `journalMode` / `busyTimeout`。
- postgres：`type: postgres`，`connectionString` 必填，可选 `schema` / `preparedSessionCacheSize`。
- 落在 `<DSH_HOME>` 下的路径必须写成 `!!js` 表达式（如 `path: !!js dshHomePath('sessions', 'dsh.sqlite')`）：字面路径是写配置那台机器的路径。

## 边界

- postgres 需要一个可连的库；sqlite 内置，不用另装服务。
- 同一条数据面只装一种持久化：启用本插件时官方的 JSONL 实现被禁用。
- 关掉本插件后回到官方 JSONL 落盘，RDB 里已有的会话不会自动搬过去。
