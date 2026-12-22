# user 消息的出口与 source 窄面

状态：已实现——能力层转出 `createUserMessage`（`source` 收本仓声明的 kind），扩展层不引上游、也不合并别人的接口。
上行：[能力层](./20261113-能力层.md)
关联：[契约形态与词汇](../../../../devpackages/contract-generator/.agents/standards/CONTRACT_SHAPES.md) · [根规范的类型与令牌](../../../../.agents/standards/HOW_TO_WRITE.md)

## 背景与问题

扩展层要继续一次挂起的会话时，得投一条 continuation 的 user 消息（`source.kind` 用本仓自己的值，如 `'agent-suspend'`）。上游 `createUserMessage` 的 `source` 只认 `MessageSourceMap`（上游各包 `declare module "@deepseek-ai/dsh-llm"` 的合并表），而扩展层不引上游、也不许往别人的接口里合并成员。范围：能力层给的 user 消息出口与 source 形状；非目标：上游消息的字段与冻结实现（照上游）、扩展层的 continuation 策略。

## 现状事实

1. **上游的 `source` 表是封闭的**：`MessageSourceMap` 的每个 kind 都由某个上游包在自己文件里 `declare module "@deepseek-ai/dsh-llm"` 加上；`MessageSource = MessageSourceMap[keyof MessageSourceMap]`。
2. **包根只转出了三个造消息的函数**：`createMessage` / `createDeveloperMessage` / `createToolResultMessage`；`createUserMessage` 没有出口。
3. **契约面已有消息词汇**：`MessageSource` / `UserMessage` / `ContentBlock` 走 `_internal/agent-vocabulary.contract.ts`（类型面，两端共用）。
4. **两条扩展层的硬约束**：不引上游（`packages/agent-ex/AGENTS.md` 的红线 2）；不许 `declare module "<非通配模块>"`（`zephyr-types/no-module-augmentation`，全仓 lint）。

## 设计与边界

1. **契约面加一个 source 窄面**（`_internal/user-message-source.contract.ts`）：`UserMessageSource = { readonly kind: string }`。扩展层在自己文件里声明自己的 source 形状，谁的表都不用合。
2. **包根出 `createUserMessage`**（`src/user-message.ts`）：签名与上游同名同形，只把 `source` 换成 `UserMessageSource`；运行时转调上游 `createUserMessage`（同一个实现，不重造 id 铸造与冻结）。
3. **形状守卫 `isMessageSource`**：上游 `MessageSourceMap` 是类型表（merge-extensible，运行期没有字段要求）；守卫只判 `kind` 是字符串，把 `UserMessageSource` 交回上游那张封闭表——判据不是业务校验，是那条形状转换的落点。
4. **不动契约面「不转出上游类型」的既有规则**：`UserMessageSource` 是本仓词汇（不是上游转出），与上游 `MessageSource` 并列从契约面出。

## 接口与契约

1. **`createUserMessage(input)`**（`@morlay/dsh-agent` 包根）：入参 `{ content, source: UserMessageSource }`，返回冻结的 user 消息（带 id 与 `role: 'user'`），类型与上游同形。
2. **`UserMessageSource`**（`@morlay/dsh-agent/contract`）：`{ readonly kind: string }`；上游 `MessageSource` 是它的子类型，两者都收。
3. **契约变更**：无（`UserMessageSource` 是本仓新词汇，不是上游声明的投影）。

## 行为与边界

1. **自定义 kind 的 source**（如 `'agent-suspend'`）：造出冻结的 user 消息，`content` 与 `source` 原样落账。
2. **上游 `MessageSource`**（如 `{ kind: 'user' }`）：照旧收。
3. **`source` 没有字符串 `kind`**（绕过类型的调用）：抛 `TypeError`——上游类型表在运行期没有校验，这条守卫只挡这一类，类型内调用走不到。

## 验收与验证

1. 自定义 kind 的 source 造得出冻结的 `role: 'user'` 消息，`content` / `source` 原样。
2. `source` 缺字符串 `kind` 时抛 `TypeError`。
3. 值从 `@morlay/dsh-agent`、类型从 `@morlay/dsh-agent/contract` 取得到，扩展层不新增上游 import。

## 取舍

1. **让扩展层自己 `declare module "@deepseek-ai/dsh-llm"`**：否掉——它不引上游，且 `declare module` 别人的接口被 lint 禁。
2. **能力层重造一条 user 消息（`randomUUID` + 深冻结）**：否掉——那是把上游 `createMessage` 的行为抄一遍，上游一变就失配；转调同一实现即可。
3. **`source` 收 `unknown`**：否掉——写错 kind 就无形状可依；`{ readonly kind: string }` 是最小的可判形状。

## 风险、已知限制与未决问题

1. **已知限制：只判「有字符串 `kind`」**：`UserMessageSource` 不查 kind 的取值；认不出的 kind 由消费方按上游「switch on kind and fall through unknowns」的规矩落到 unknown。
2. **未决：无**。
