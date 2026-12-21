# scope 参数在 wire 上是 id，不是宿主对象

状态：已实现——descriptor 的 `wire` 取查找表的键、客户端 schema 按 id 的类型生成。
背景：上下文参数（`@RemoteScope` receiver、命中 `TypertLookupMap` 的参数）在 wire 上若按宿主对象走，gateway 编解码不了；要定成 id 与两条生成约束。
范围：上下文参数（`@RemoteScope` 的 receiver 与「参数类型命中 `TypertLookupMap` 宿主对象」的方法）在 wire 上的形态与两条生成约束。
非目标：gateway 的编解码实现；`acceptsUndefined` 的语义（上游）。
关联：[设计 用 AST 合成 typert 产物](./20261016-AST合成typert产物.md) · [如何验证](../standards/HOW_TO_VERIFY.md)

## 一、决定

1. **上下文参数在 wire 上的载荷是一个 id**：宿主侧签名是 `list(agent: Agent)`，wire 上是 `agentId`。理由：宿主对象不过 wire，gateway 按 id 查表。
2. **`wire` 名取查找表的键**（`lookup.key` + `Id`），不拿参数名也不拿 `method.scope` 兜底。理由：一个方法可以有多个 lookup 参数（此时没有 `scope`），从 `method.scope` 取会写出 `undefinedId`。
3. **客户端参数的 schema 按 id 的类型生成**（`SessionId` → `z.string()`），不按参数节点声明的宿主对象类型生成。理由：按宿主对象生成会让客户端发对象、服务端按字符串 `parse`。

## 二、现状事实

1. **descriptor 形状**：`{ name: 'agent', wire: 'agentId', source: 'lookup', lookup: 'agent', codec: { mode: 'strict', typeSymbol: '@deepseek-ai/dsh-session/types#SessionId', create: … } }`。
2. **命中判据（与上游 `analyzer.ts` 对齐）**：按**宿主对象类型**命中（参数类型必须是 lookup 表里那个宿主类型，如 `Agent` / `WorkspaceFileScope`）；参数名必须等于 lookup key、且不能 optional；`@RemoteScope` 是 Context receiver，descriptor 写作 `invocation: { kind: 'context', context, wire }`，不占业务 `parameters`（它只要求 `TypertContextMap` 条目）；direct 方法**恰好一个** lookup 参数、且同名条目也在 `TypertContextMap` 里时，descriptor 才写 `scope`；同一方法只能有一个 `@Remote` / `@RemoteScope`，取消通道必须是末尾的 `signal: AbortSignal`（名字与类型缺一即报错）。
3. **不能按 wire id 类型命中**：`SessionId` 同时是 agent / session / workspaceFileScope 的 wire 类型，按它认会把 `list(sessionId)`、`retain(sessionId, id)` 误当 workspaceFileScope 参数——gateway 会把对象塞进这个位置，宿主拿它当字符串查表，于是终端清单恒空、`retain` 恒 `terminal/unavailable`。

## 三、验收判据

1. 上游判据逐条落地（声明表形态、lookup 参数、scope 推导、`@RemoteScope` receiver、取消通道）。
2. 产物三件套的端到端形态。
3. 报错类型可分辨：可选参数缺字段是 `gateway/arguments-invalid`，值形态不对是 `gateway/input-invalid`——排查时先看报错类型再定方向。

## 四、取舍

1. **按 id 类型命中 context 参数**：否。同一个 id 类型被多个域共用，命中范围会宽到把普通参数算成 context。
2. **客户端 schema 按宿主对象形态生成**：否。见决定第 3 条：客户端发对象、服务端按字符串解析，边界校验必红。
