# 会话事件补发到 agent scope

状态：已实现——补发行由 `provideAgentLoop()` 的清单提供，机制、前提与判据即本文。
上行：[能力层](./20261113-能力层.md)
关联：[本层如何写](../standards/HOW_TO_WRITE.md) · [上游基础装配](./20261113-上游基础装配.md) · 债 [会话事件的派发点在根上](../debts/20261221-会话事件派发点在根上.md)

## 背景与问题

上游监听器挂在 agent scope，而本仓会话存储是根上一行——要定怎么让该会话的 agent 收到事件。约束：补发在适配层眼里是「改变上游行为」（红线 3 只允许「包一层」那种形态），本文记机制、前提、判据与这项取舍；这是为两套运行时共存主动选的形状（上游监听在 agent scope、本仓会话存储是根上一行）。范围：agent 循环里「每一步都追加一条一模一样的 system-reminder 快照」这件事的机制与补发——谁在根上收 `session/event`、怎么只让该会话所属 agent 的监听器收到。非目标：上游 `RuntimeContextProjection` 的投影算法、会话存储的实现、会话事件的 wire 形状。

## 现状事实

1. 上游 `RuntimeContextProjection`（`vendor/deepseek-harness/packages/core/agent-loop/src/runtime-context.ts`）把 `ctx.on('session/event', …)` 挂在 **agent scope** 上（`agent.ts` 的 `this.ctx = this.scope.ctx`）。
2. `session.append` 经 `entry.emitCtx` 派发（`vendor/deepseek-harness/packages/core/session/src/index.ts`），而 `emitCtx` 是**会话存储实例的 ctx**——本仓的 `provideSession()` 是根上的一行。
3. cordis 的事件只向上流：`scopeTarget` 的 filter 只放行「tag 是 dispatch key 或其祖先」的监听器（`vendor/deepseek-harness/packages/core/scope/src/index.ts`）。根上 emit 的事件到不了子 scope 的监听器。
4. 于是上游 `project()` 的 `retained` 永远是 `undefined`，「与上次相同就不发」永远不成立——每个请求追加一条新快照，几轮后历史里堆满同一段文本：白烧 token，也让模型分不清哪一份是当前的。
5. 复现：在同一会话里连发同一步请求，`session/event` 在 agent scope 上的接收次数为 0、在根上是全部。

## 设计与边界

1. **在根上收 `session/event`，再定向派发到该会话所属 agent 的 scope**（`AgentSessionEvents`，owner `@morlay/dsh-agent-loop`）。理由：上游监听器挂在 agent scope，根上这一层是唯一补发点。
2. **定向，不用 `agent.ctx.emit`**：`ctx.emit` 会触发该 ctx 及其祖先上的监听器，直接在 agent scope 上 emit 会让根上的监听器（持久化、投影缓存）再收一次——双写。定向靠上游 `scopeTarget` 的同一个过滤符号（`Symbol(cordis.filter)`）构造 carrier，只放行「`scopeOf(hookCtx) === 本 agent 的 scope key`」的监听器。
3. **不引入 `@deepseek-ai/cordis` 的运行期依赖**（`zephyr` 只是 peer，且只有 type import）：过滤符号从上游自己构造的 carrier 上取一次（`scopeTarget({}, undefined)` 的产物），取不到就整条不装——宁可保留上游行为，也不双触发。
4. **`dispatch` 只解析不调用**：拿到的监听器由调用方逐条调用（与上游 `collectSessionCallbacks` 同一手法）。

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

1. **`AgentSessionEvents`**（`dsh-agent-loop/src/agent-session-events.service.ts`）拥有：根上的 `session/event` 订阅、会话到 agent 的映射、定向 dispatch 与 carrier 的过滤条件；不拥有：上游投影的比对算法、会话存储的派发点、事件的内容；依赖方向：依赖上游 `scopeTarget` 构造的过滤符号（取一次）与 `agents` 注册表，被 `provideAgentLoop()` 的清单装到应用根；接缝：`provideAgentLoop()` 的清单条目与 `dispatch`。
2. **上游 `RuntimeContextProjection` 与 `SessionDefault`（存储）**：拥有投影算法与 `emitCtx` 的派发点；不拥有补发；等它们改到 agent scope 时本模块整条删除（债见下）。

## 接口与契约

1. **装配落点**：`provideAgentLoop()` 的清单带 `AgentSessionEvents`（`apps/zephyr-custom` 的 `provideAgentLoop(without(ToolExecutorNative))` 因此也带上）。
2. **读 cordis 的 `events` / `effect`**：本仓的 `Context` 面没有这两个成员，文件用 `Reflect.get` 与形状判据收窄（无需双断言；lint 的 `typescript/no-unsafe-type-assertion` 不许 `as unknown as`）。
3. **顺序约束**：只在根 ctx 上订阅；`dispatch` 只解析监听器、由调用方逐条调用，自己不调。
4. **错误模式**：取不到过滤符号 → 整条不装，保留上游行为，不双触发。
5. **配置要求**：前提是「会话存储是根上的一行」——若 `sessions` 服务按 scope 提供，本模块会变成双触发，必须删（见「风险、已知限制与未决问题」）。

契约变更：无。

## 行为与边界

1. **正常路径**：内容变了发新的一条；没变不发（第二份快照里的引导语变化不算内容变化）。
2. **不双触发**：根上注册的监听器收到的事件数等于本轮真实 `append` 的事件数。
3. **取不到过滤符号**：整条不装，保留上游行为（每步一条快照）。
4. **代价**：每个会话事件多一次 `dispatch` + 一次 map 查找（每步几条，可忽略）；会话对象到 agent 的映射按 `WeakMap` 存，agent scope 卸载时摘掉。

## 验收与验证

1. 没变就不重发（每步请求里只有一条、日志里只落一条）。
2. 补发不双触发（根上监听器收到的事件数等于本轮真实 append 数）。
3. 内容变了要发新的一条（不把变化吃掉）。

## 取舍

1. **在 agent scope 上直接 `emit`**：否掉——会触发祖先上的监听器，持久化与投影缓存各收一次，双写。
2. **引 `@deepseek-ai/cordis` 拿那个过滤符号**：否掉——为一条 symbol 多一条运行期依赖；从上游构造的 carrier 上取，取不到就不装。
3. **改存储层的 `emitCtx`**：否掉——那是上游行为，改它就等于改上游，不在本层的红线允许范围内。
4. **把补发做成默认关的开关**：否掉——开着才是当前行为，默认关等于没修，另一档没人验。
5. **按会话缓存快照再统一 append**：否掉——投影缓存已经在上游，第二份缓存是第二个真源。

## 风险、已知限制与未决问题

1. **已知限制：会话存储是根上一行**：若它变成 agent-scoped（`sessions` 服务按 scope 提供），上游自己就能收到事件，这条补发会变成双触发——那时删掉 `AgentSessionEvents`（清单里的 `AgentSessionEvents` 与 `agent-session-events.service.ts` 一起走）。
2. **债（等上游）：派发点在根上**——机制存续的根因与销账条件见 [会话事件的派发点在根上](../debts/20261221-会话事件派发点在根上.md)。
