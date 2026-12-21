# fork 自己落库：跳过上游对同一份前缀的 surface replay

状态：已采纳——`fork` 的落库走本包的 `forkedDataOf` / `createFork`，不走上游 `sessionData.create`。
背景：上游 `session/fork` 取 `(await sessionQuery.observeSession(id)).data.fork(childId, { at })`；把 `buildForkCreation` 的结果交给 `ctx.sessionData`（上游 `session-data-persisted`）的那条路里，`validateSessionLog(..., "shared-frozen", projections)` 会对**整段**日志（真机样本约两万条事件 / 30MB）按面推进一遍——它是上游为「陌生字节写进来」设的闸。fork 的前缀不是陌生字节：它来自已存储、且入链时已被同一套校验过的父会话日志。

## 决定

观测数据面的 `fork` 自己落库，不走 `sessionData.create`；位置在 `src/data/observed-session-data.ts`（`forkedDataOf`）与 `src/data/store/write-path.ts`（`createFork`）。

```
buildForkCreation(...) → checkSessionLog(..., "shared-frozen")   ← 保留（结构 / 连续性 / 继承切点）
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
- **接受的前提**：父会话能进库就已过同一套校验（写路径与读路径的 `validateStoredEvents`），surface 层面的坏死只可能来自外部改库；那种坏库会先在 `sessionAdmin/consistency` 与读路径炸。
- **上游行为不变**：vendor 未动，跳过的只是「我们自己的实现选择走哪条落库路」。
- **回退**：换成上游 `service.create(header, creation.options)`，`forkedDataOf` 与 `ForkedSessionData` 一并删——调用方不需要改。

## 判据

1. 子会话的切点前缀逐条与父会话相同、继承标记落位、子会话日志从 0 连续。
2. fork 只复制桥接行：事件行不翻倍、桥接行 = 父 + 子。
3. 并行 fork 的子会话重开后 seq 从 0 连续。
