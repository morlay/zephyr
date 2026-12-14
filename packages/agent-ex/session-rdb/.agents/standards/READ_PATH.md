# 读路径

- 这份管读口的口径：三类读、条件怎么进 SQL、怎么证明没白读。
- 不写产品行为：日志与继承的语义见[会话日志、派生与继承](../designs/20261209-会话日志、派生与继承.md)，目录与依赖见[面与依赖方向](./CODE_LAYOUT.md)。
- 相邻：接缝索引与命令见[测试与验证](./TESTING.md)；格式见根 [文档格式](../../../../../.agents/standards/RECORD_FORMAT.md)。

**必须**：凡「按条件取一部分」的读，条件进 WHERE；不许先把整份日志读进内存再过滤 —— 接管持久化就是为了把这一步交给数据库。

## 三类读

```mermaid
flowchart TD
  A["读请求"] --> B{"一次要的是快照还是子集"}
  B -- 子集 --> C["条件读：条件进 WHERE，<br/>分页与 total 一次查完，聚合进 SQL"]
  B -- 单会话完整快照 --> D["单会话完整读：允许整段，<br/>但要有界缓存或只取窄列"]
  B -- 只为本实例的派生服务 --> E["派生重算：认内存对象，不回库"]
```

1. **必须** 条件读：`filterSessions`、`filterEvents`、`listEvents`、`sessionAdmin/rows`、`usage`。只返回命中行，`LIMIT` / `COUNT` / 聚合都在 SQL 里。
2. **必须** 单会话完整读：`load`、`readSession`、`observeSession`、`readSurface`、`readEvent`。允许整段，但要有界缓存（`preparedSessionCacheSize`）或只取窄列。
3. **必须** 派生重算：撤回后的检查点写回、`rewindKeepLength`、`balanceRewindPrefix`。认刚被截断的内存对象，库里的 head 可能还没跟上。

判据：`pnpm exec vitest run packages/agent-ex/session-rdb/src/data/__tests__/read-path.spec.ts packages/agent-ex/session-rdb/src/__tests__/read-entry.spec.ts`（「load 只读一遍事件」「rewind 的类型查询只取 fSequence / fType 两列」「六个入口读同一个 fork 子会话：父段与自己的段都读得到」）。

## 怎么写

1. **应当** 条件只有一个 home：`src/admin/filters.ts` 的 `sessionFilterCondition` / `eventFilterCondition`（含 `nullableInList`）。加筛选条件只改这里，不在 service 里补 `Array.filter`。
2. **应当** 列引用只有一个 home：`src/data/store/read-model.ts` 的 `columns`；对外的读法是 `sessionFilterColumns()` / `eventFilterColumns()`，只在那里加列。
3. **应当** `null` 走 `IS NULL`：塞进 `IN (...)` 会静默丢行。
4. **应当** 窄列优先：`f_data` 是最大的一列，取它之前先问「这条判据真的需要事件体吗」。
5. **应当** live 会话先 `flush` 再读库：flush 之后库读与内存读等价；为「快一点」再走内存就是第二条读路径。
6. **必须** 继承会话按 seq 合并两段（父段加自己的段）：区间不重叠，合并即有序，不许读进内存再去重。
7. 表名只有一个 home，见[面与依赖方向](./CODE_LAYOUT.md)的判据 4；管理面与端点只经日志端口。

上面 1、2、3、5 挂不上判据（「这里该不该补一个条件 / 是不是又走了内存」要读 diff 判），评审人工：看新加的筛选与读口有没有把口径分叉成两份。

## 怎么证明没白读

三条任选其一（**可以**），都要能复现：

1. 给后端套计数器，断言「只读命中那几行」。
2. 把不该读的列塞成 `'BROKEN'`，读路径若无其事即说明没读它。
3. 断言 `SELECT` 的列清单里没有 `f_data`。

断言「内存没涨」不算证明 —— GC 时机不可控；要断言**读的行数**。

## 不下推的地方（都有理由）

1. `filterSessions` 的归档过滤：归档集合是 workspace 域的 global（与页面归档动作同源），不是会话行的列；先按行筛再按集合过，读量不变。
2. `filterSessions` 的 ORDER BY / LIMIT：上游 `SessionQuery.filterSessions` 没有 limit 语义（要返回全集）；加 limit 是改契约，不是改读法。
3. `readSurface`：`surface` 是折叠的两态，不是列；无 replace 的会话已退化为「`f_surface_op` 是否存在」的四列读。
4. `filterEvents` 的 surface 与 text：surface 要折叠结果、text 要语义抽取，都不下推，在命中行上再判。

## 会再犯的反例

1. 把整份日志 `load` 出来再 `Array.filter`：同库同事件读两遍、缓存两份。
2. 用 live 会话的同步历史读当第二读路径：查库前 flush 就够。
3. `headerOf` 用 `load`：读完整日志只为拿一行 header。
4. 在 service 里内联表名拼条件：列引用的 home 会分叉成两份。
5. 给 `observeSession` 加「读不到就回内存」的兜底：把「库里日志不完整」这个事实藏起来。

## 已知未覆盖

会话侧的下推没有断言：事件侧有「按 seq 区间筛选只反序列化命中那几行、列表不读 `f_data`」的计数加探针用例，会话侧（`filterSessions` 的 id / cwd / parent / createdAt）没有等价用例。补它要一个上万会话行的库与一次 `selectSessionRows` 计数。
