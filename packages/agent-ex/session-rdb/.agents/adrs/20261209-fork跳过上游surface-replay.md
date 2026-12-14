# fork 自己落库：跳过上游对同一份前缀的 surface replay

状态：已采纳（2026-12-09）。位置：`src/data/observed-session-data.ts`（`forkedDataOf`）、`src/data/store/write-path.ts`（`createFork`）。
背景：上游 `session/fork` 取 `(await sessionQuery.observeSession(id)).data.fork(childId, { at })`（`commands.ts:300`）；让观测数据面把 `buildForkCreation` 的结果交给 `ctx.sessionData`（上游 `session-data-persisted`）的那条路里有两段全量工作：

```
session-data-persisted/src/index.ts:24  checkSessionLog(...)                                    结构校验
session-data-persisted/src/index.ts:29  validateSessionLog(..., "shared-frozen", projections)    结构校验 + **逐事件 surface replay**
```

`validateSessionLog` 是对**整段**日志（真机样本 `session-d049c8d9` 量级：约两万条事件 / 30MB）按面推进一遍，属于上游为「陌生字节写进来」设的闸。
fork 的前缀不是陌生字节：它来自**已存储、且入链时已被同一套校验过**的父会话日志（观测读的就是它）——同一份事实算第二遍。

## 决定

观测数据面的 `fork` 自己落库，不走 `sessionData.create`：

```
buildForkCreation(...) → checkSessionLog(..., "shared-frozen")   ← 保留（便宜：结构 / 连续性 / 继承切点）
appendInheritedSeedMarker(log)                                  ← 保留（子会话日志的继承标记）
persistence.create(header, { inheritedEventCount, parentSource })← 前缀共享落库（见 createFork）
new ForkedSessionData(log, handle, deps)                        ← 可写数据面，flush/close 与上游同一口径
```

## 考虑过的选项

1. **走上游那条路**（`sessionData.create` → `validateSessionLog` 的逐事件 replay）：多付一遍 surface replay，代价随日志线性增长，而这份前缀入链时已被同一套校验过。
2. **连 `checkSessionLog` 一起跳过**：结构 / 连续性 / 继承切点这三项便宜且是入链前提，跳过就没人守。

## 后果

- **收益**：热态 fork 少付一遍整段 replay（真机样本上约一秒的量级，随日志线性增长）。
- **风险转移**：父会话日志若 surface 已不一致（结构对、面序列坏），错误从 fork 时推迟到子会话第一次构造 / 读时。
- **接受的前提**：父会话能进库就已过同一套校验（写路径 `validateStoredEvents` + 读路径整段读的 `validateStoredEvents`），surface 层面的坏死只可能来自外部改库（`docs/` 之外的运维动作）——那种坏库会先在 `sessionAdmin/consistency` 与读路径炸。
- **上游行为不变**：vendor 未动，跳过的只是「我们自己的实现选择走哪条落库路」。
- **回退路径**：删掉 `forkedDataOf`、恢复 `service.create(header, creation.options)`，`ForkedSessionData` 可一并删；回退后热态 fork 再多付一遍 surface replay（随日志线性增长）。
- **判据**：`src/data/__tests__/observed-session-data.spec.ts` 断言切点前缀逐条与父会话相同、继承标记落位、子会话日志从 0 连续（结构校验与标记都在）。
- **判据**：`src/data/__tests__/persistence.spec.ts` 断言「fork 只复制桥接行」——事件行不翻倍、桥接行 = 父 + 子；删掉父会话的桥接行与会话行后子会话仍读得出完整前缀。
- **判据**：`src/__tests__/multi-session.spec.ts` 断言并行 fork 的子会话重开后 seq 从 0 连续（落库形状不变）。
