# per-agent 装配的 scope 声明与分派

状态：已实现——工具行标 `@AgentScoped()`，装配器把带 scope 的行装进每个 agent 的 `agentCtx`。
上行：[能力层](./20261113-能力层.md)
关联：[上游基础装配](./20261113-上游基础装配.md) · [能力层](./20261113-能力层.md) · [本层如何写](../standards/HOW_TO_WRITE.md) · 框架层 [公开接口（令牌与装配流水）](../../../zephyr/zephyr/.agents/designs/20261104-zephyr-dsl.md)

## 背景与问题

工具行按 agent 一份才有每会话隔离——要定行怎么声明 scope、装配器怎么按 scope 分派。约束：scope 是装配期的分类，不在运行期判断。范围：`@Injectable()` 的 scope 声明、装配器如何按 scope 分派、事件字段绑哪个 ctx、per-agent 行的 deps 怎么给、行内怎么拿 agent、哪些行不挪。非目标：上游 `AgentSetup` 的调用细节（`vendor/deepseek-harness/packages/core/agent/src/index.ts`）；框架层 `ScopedRows` / `mountRows` / `scopedDeps` 的实现（`packages/zephyr/zephyr/src/scoped-rows.ts`、`bootstrap.ts`、`compat/from-cordis.ts`，设计与接口见框架层 [公开接口（令牌与装配流水）](../../../zephyr/zephyr/.agents/designs/20261104-zephyr-dsl.md)）。

## 现状事实

1. **触发点**：`dsh-agent-loop` 的 `AgentLoopDefault` 就地包 `ctx.agents`（上游注册表）的三条创建入口 `create` / `createFromData` / `resume`，把 `AgentScopedRows.install(agentCtx)` 链到调用方 `setup` 之后。上游 `AgentLoop.createAgent` / `resume` / `createFromData` 是 private，对外入口只剩注册表（`AgentLoop.create` 也经 `ctx.agents.create` 走同一条路）；`AgentRegistry.setFactory` 是独占的（重复注册抛 `an agent factory is already registered`），`setup` 由下游传入——注册表这三个方法就是缝。
2. **`fromCordis.mount` 的 owner 跟着 scope 走**：按 `kRowOwner` 分派，装配器装到哪一层、服务就属于哪一层（根的行用根，`@AgentScoped()` 的行用该 agent 的 `agentCtx`；直接 `mount(ctx)` 时回落 `ctx.root`）。
3. **行内拿 agent 用 `agentOfScope(ctx)`**（`packages/agent/dsh-agent/src/agent-scope.ts`）：agent 的 scope 键就是 agent 本身（上游 `createScope(loopCtx, agent)`），per-agent 行在自己的 `onInit(ctx)` 里据此拿到它——不按名字读，也不要框架把 agent 显式传进来。
4. **分派结论**：工具行 per-agent（`ToolSkill` / `ToolFs` / `ToolBash` / `ToolFsSearch` / `ToolJobs` / `ToolAskUser` / `ToolExecutorPtc`；工作目录的写面由宿主侧 `ctx.workingDirectory.set` 与 SDK 的 `setWorkingDirectory` 承担，没有对应的工具行）；服务留在应用根（`WorkingDirectoryDefault` / `SkillDefault` / `JobRegistryDefault` / `PtcRuntimeDefault` / `McpResources`，状态本来就按 `scopeOf(ctx)` 分层；另有 `provideToolPolicy` / `providePtc` / `provideSkill` 三组的行留在应用根）；端点宿主留在根（`JobControllerRow` / `SkillCatalogRow` / `FileReferenceServiceRow` 这类带 `remoteDescriptor` 或上游单例的，per-agent 会重复注册同名端点）。
5. **量法的判据**：对每个消费方问一句「同一个 agent 里的两个会话，这个服务该不该共享？」——该共享留 root，不该才 `@AgentScoped()`。

## 设计与边界

1. **Provider 自带 scope 声明，值是 symbol 且不导出**：`@Injectable` 的 `scope` 选项收它，agent 域的键在 `dsh-agent` 里（`Symbol.for("morlay.dsh-agent.scope.agent")`）。理由：symbol 是唯一身份、可作键、`Symbol.for` 让跨包同形；不导出是因为它只是装配器内部的分类键——对外只有装饰器，否则又得有人记住「哪些 scope 存在」。
2. **`@AgentScoped()` 是 `@Injectable({ scope: <ScopeAgent> })` 的别名**：外部唯一能表达 scope 的方式，默认不给 scope 就是 root；它没有额外行为，也不产生额外标记。
3. **装配器按 scope 过滤**：装清单时把声明了 scope 的行挑出来，在每个 agent 的 `agentCtx` 上装（上游钩子 `CreateAgentOptions.setup`）；没有 scope 的照旧装应用根。装配器不认识 agent——它只按 symbol 分组，装行能力交给宿主（`ScopedRows`）。
4. **事件字段绑「该行装配时用的那个 ctx」**：`agentCtx` 上装的行，令牌的 `bus` 就是 `agentCtx`，订阅落在该 agent 的 scope，不需要显式传 ctx。
5. **per-agent 行的 deps 换成那一层的代理**：上游 `ctx.tools.register(...)` 的作用域取自服务实例自己的 ctx，把根上那份实例直接交进去，工具就注册在根，第二个 agent 再装同一个工具名直接抛。理由：per-agent 行的依赖落在该 agent 的 ctx 上；root 行的 deps 行为不变。

```mermaid
flowchart TD
  DECL["行声明：@AgentScoped()<br/>= Injectable({ scope: ScopeAgent })"] --> GRP
  PLAIN["行没声明 scope"] --> GRP
  GRP{"装配器：按 symbol 分组"} -->|有 scope| SCOPED["ScopedRows.install(agentCtx)"]
  GRP -->|无 scope| ROOT["装应用根"]
  SCOPED --> CTX["行的 ctx = agentCtx<br/>bus / 订阅 / kRowOwner 都落在这一层"]
  CTX --> DEPS["deps 经 scopedDeps 包成该层代理"]
  ROOT --> RDEP["deps 用根上实例"]
```

1. **本层：scope 声明与分派接线**（`dsh-agent` 的 `agent-scope.ts`、`dsh-agent-loop` 的 `AgentLoopDefault`）拥有：`@AgentScoped()` 这一个声明面、`agentOfScope(ctx)` 读法、三条创建入口把 `install(agentCtx)` 链到 `setup` 之后，以及「现状事实」4 的分派结论；不拥有：按 symbol 分组与装行的算法（`ScopedRows` / `mountRows`）、deps 代理的包装（`scopedDeps`）——两者归框架层 `packages/zephyr/zephyr`，设计见[公开接口（令牌与装配流水）](../../../zephyr/zephyr/.agents/designs/20261104-zephyr-dsl.md)；依赖方向：依赖框架层的装配内核（`ScopedRows`）与上游 `agents` 注册表，被各域的工具行与端点行使用；接缝：`@AgentScoped()` 装饰器与 `agentOfScope(ctx)`。
2. **框架层模块（不在本层）**：`ScopedRows`（`packages/zephyr/zephyr/src/scoped-rows.ts`）、`mountInstance` / `mountRows`（`bootstrap.ts`）、`scopedDeps`（`compat/from-cordis.ts`）的拥有面与接缝由框架层负责，本层只在上面声明 scope、按 scope 分派；框架层变更时本层跟着接线。

## 接口与契约

1. **消费方只需要知道两件事**：给行加 `@AgentScoped()` 就表示「这行按 agent 一份」；行内要 agent 就用 `agentOfScope(ctx)`（拿不到就是 `undefined`，不是抛错）。
2. **`@AgentScoped()`**：等价 `@Injectable({ scope: Symbol.for("morlay.dsh-agent.scope.agent") })`；scope symbol 不导出。
3. **顺序约束**：带 scope 的行只能经 `ScopedRows.install(agentCtx)` 装到指定 ctx，装配器装在三条创建入口的 `setup` 之后；root 行照旧装应用根。
4. **错误模式**：per-agent 行的 deps 塞了根上实例 → 第二个 agent 装同名工具直接抛（上游原话：`tool "skill" is already registered (for a per-agent variant, register through that agent's agent.ctx instead)`）。

契约变更：无。

## 行为与边界

1. **正常路径**：建 agent → 上游调 `setup` → `install(agentCtx)` 把带 scope 的行装到该 agent 的 ctx → 工具出现在该 agent 的 tools 注册表上，agent 收起时随 scope 撤销。
2. **错误**：per-agent 行的 deps 进了根上实例 → 第二个 agent 装同名工具直接抛（见「接口与契约」4）。
3. **边界**：三条创建入口（`create` / `createFromData` / `resume`）都装 per-agent 行；`AgentLoop.create` 经注册表的 `create` 走同一条路，也带 per-agent 行。`scopeOf` 已降级为纯诊断，没有运行期分支依赖它。

## 验收与验证

1. 带 scope 的行不出现在应用根，只能经 `ScopedRows.install` 装到指定 ctx。
2. per-agent 工具行装到 agent ctx 之后才登记工具，卸载后撤销。
3. 本层装配在真应用里装得起来。

## 取舍

1. **手写 per-agent 清单**：否掉——声明说 agent、实际装 root 的裂缝会重新出现，且清单是第二个 home。
2. **加 `onIn` / 运行时 `scopeOf` 判断**：否掉——把「这行属于哪一层」变成运行期判断，装配期看不出装错。
3. **导出 scope symbol**：否掉——消费方一碰就得维护「哪些 scope 存在」，等于第二份分组事实。
4. **给端点宿主也标 `@AgentScoped()`**：否掉——同名端点重复注册直接抛，且端点本来就是应用级单例。
5. **按 scope 自动发现行**：否掉——装配仍是显式清单，scope 只决定装到哪一层。

## 风险、已知限制与未决问题

1. **未决问题**：无。
2. **已知限制：装配器不认识 agent**：它只按 symbol 分组，分派错（把该留根的服务标成 `@AgentScoped()`）的表现是同一 agent 的多个会话各自一份状态，装配期不报错——靠「现状事实」5 的量法判据核。
