# 会话事件补发到 agent scope（`AgentSessionEvents`）

状态：已落地——补发行由 `provideAgentLoop()` 的清单提供，机制、前提与判据即本文。
范围：agent 循环里「每一步都追加一条一模一样的 system-reminder 快照」这件事的机制与补发：谁在根上收 `session/event`、怎么只让该会话所属 agent 的监听器收到。
非目标：上游 `RuntimeContextProjection` 的投影算法、会话存储的实现、会话事件的 wire 形状。
关联：[债 20261119-会话事件在适配层补发到agent-scope](../debts/20261119-会话事件在适配层补发到agent-scope.md) · [本层如何写](../standards/HOW_TO_WRITE.md)

> 补发在适配层眼里是「改变上游行为」（红线 3 只允许「包一层并记债」那种形态）：欠账与销账条件在债里，本文只记机制、前提与判据。

## 一、决定

1. **在根上收 `session/event`，再定向派发到该会话所属 agent 的 scope**（`AgentSessionEvents`，owner `@morlay/dsh-agent-loop`）。
2. **定向，不用 `agent.ctx.emit`**：`ctx.emit` 会触发该 ctx 及其祖先上的监听器，直接在 agent scope 上 emit 会让根上的监听器（持久化、投影缓存）再收一次——双写。定向靠上游 `scopeTarget` 的同一个过滤符号（`Symbol(cordis.filter)`）构造 carrier，只放行「`scopeOf(hookCtx) === 本 agent 的 scope key`」的监听器。
3. **不引入 `@deepseek-ai/cordis` 的运行期依赖**（`zephyr` 只是 peer，且只有 type import）：过滤符号从上游自己构造的 carrier 上取一次（`scopeTarget({}, undefined)` 的产物），取不到就整条不装——宁可保留上游行为，也不双触发。
4. **`dispatch` 只解析不调用**：拿到的监听器由调用方逐条调用（与上游 `collectSessionCallbacks` 同一手法）。

## 二、现状事实

1. 上游 `RuntimeContextProjection`（`vendor/deepseek-harness/packages/core/agent-loop/src/runtime-context.ts`）把 `ctx.on('session/event', …)` 挂在 **agent scope** 上（`agent.ts` 的 `this.ctx = this.scope.ctx`）。
2. `session.append` 经 `entry.emitCtx` 派发（`vendor/deepseek-harness/packages/core/session/src/index.ts`），而 `emitCtx` 是**会话存储实例的 ctx**——本仓的 `provideSession()` 是根上的一行。
3. cordis 的事件只向上流：`scopeTarget` 的 filter 只放行「tag 是 dispatch key 或其祖先」的监听器（`vendor/deepseek-harness/packages/core/scope/src/index.ts`）。根上 emit 的事件到不了子 scope 的监听器。
4. 于是上游 `project()` 的 `retained` 永远是 `undefined`，「与上次相同就不发」永远不成立——每个请求追加一条新快照，几轮后历史里堆满同一段文本：白烧 token，也让模型分不清哪一份是当前的。
5. 复现：`runtime-context-dedup.spec.ts` 的第一条用例；或在同一会话里连发同一步请求，数 `session/event` 在 agent scope 与根上的接收次数（前者为 0，后者是全部）。

```mermaid
sequenceDiagram
  participant STORE as 会话存储（根上一行）
  participant ROOT as 根 ctx
  participant ASE as AgentSessionEvents
  participant AG as agent.ctx
  participant PROJ as RuntimeContextProjection（上游）
  STORE->>ROOT: emit session/event（经 entry.emitCtx）
  ROOT->>ASE: on session/event
  ASE->>ASE: 会话 → 所属 agent 的映射（WeakMap）
  ASE->>AG: dispatch（carrier 只放行该 scope 的监听器）
  AG->>PROJ: 监听器逐条调用
  PROJ->>PROJ: 与 retained 比对，未变则不 append
```

## 三、模块边界与接口

- **拥有**：根上的 `session/event` 订阅、会话到 agent 的映射、定向 dispatch 与 carrier 的过滤条件。**不拥有**：上游投影的比对算法、会话存储的派发点、事件的内容。
- **装配落点**：`provideAgentLoop()` 的清单带 `AgentSessionEvents`（`apps/zephyr-custom` 的 `provideAgentLoop(without(ToolExecutorNative))` 因此也带上）；测试装配 `loopTestProviders()` 的 `loopRow` 也带它——少了它，测试里的注入会每步重发，判据就成了「测一个不存在的装配」。
- **白名单**：这个文件要 cordis Context 的 `events` / `effect`（本仓的 `Context` 面没有），因此在 `devpackages/devkit/src/audit/rules.ts` 的 `BRIDGES` 里登记一条「另一头是 cordis Context」。
- **代价**：每个会话事件多一次 `dispatch` + 一次 map 查找（每步几条，可忽略）；会话对象到 agent 的映射按 `WeakMap` 存，agent scope 卸载时摘掉。

**深度**：删掉它，重复快照在每次请求重现，而且没有第二个地方能修——上游的监听器挂在 agent scope，根上这一层是唯一的补发点。

## 四、行为与边界

- **正常路径**：内容变了发新的一条；没变不发（第二份快照里的引导语变化不算内容变化）。
- **不双触发**：根上注册的监听器收到的事件数等于本轮真实 `append` 的事件数。
- **前提**：会话存储是根上的一行。若它变成 agent-scoped（`sessions` 服务按 scope 提供），上游自己就能收到事件，这条补发会变成双触发——那时删掉 `AgentSessionEvents`（要一起删的东西见债的销账条件）。
- **取不到过滤符号**：整条不装，保留上游行为（每步一条快照），不双触发。

## 五、验收判据

1. 没变就不重发（每步请求里只有一条、日志里只落一条）：`packages/agent-ex/session-mode/src/__tests__/runtime-context-dedup.spec.ts`。
2. 补发不双触发（根上监听器收到的事件数等于本轮真实 append 数）：同上。
3. 内容变了要发新的一条（不把变化吃掉）：同上。

## 六、取舍

- **在 agent scope 上直接 `emit`**：会触发祖先上的监听器，持久化与投影缓存各收一次，双写。
- **引 `@deepseek-ai/cordis` 拿那个过滤符号**：为一条 symbol 多一条运行期依赖；从上游构造的 carrier 上取，取不到就不装。
- **改存储层的 `emitCtx`**：那是上游行为，改它就等于改上游，且不在本层的红线允许范围内。
- **把补发做成默认关的开关**：开着才是当前行为，默认关等于没修，另一档没人验。

## 七、不做与已知债

- 债 [会话事件在适配层补发到 agent scope](../debts/20261119-会话事件在适配层补发到agent-scope.md)：补发本身是「改变上游行为」，等上游把派发点挪到 agent scope 后整条删除。
- 不做「按会话缓存快照再统一 append」：投影缓存已经在上游，第二份缓存是第二个真源。
