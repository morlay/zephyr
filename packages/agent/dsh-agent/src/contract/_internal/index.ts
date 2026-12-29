// **手写契约的转出口**（人维护，不在生成清单里）。
//
// 这里住的是生成器产不出来的东西，按「为什么它不能进生成物」分组：
//   - `agent-scope.ts`：per-agent 装配的声明面（`@AgentScoped()` / `AgentScopedRows`）。上游没有这个服务，
//     零命中；「按 agent 装配」是本仓词汇。
//   - `composition-vocabulary.contract.ts`：preset 组合的**词汇**（上游 `PresetDefinition`）。上游那个包有服务
//     （`agentPresets`），但它的契约本轮 `noContract`（见 `domains.ts` 与那条债）——词汇仍要从这里出去。
//   - `llm-vocabulary.contract.ts`：LLM 的**调用面词汇**（上游 9 条类型转出）。一律走 `/types`：从包根取会把
//     上游实现（`createRequire`、zod 表）拖进浏览器闭包。
//   - `launch-environment.contract.client.ts`：启动快照的最小读面。上游那个 `launchEnvironment` 是**值槽**
//     （`interface Context { launchEnvironment?: LaunchEnvironmentSnapshot }`）不是服务：投影成服务会把实例压在
//     同一个槽上，`launchEnvironmentOf(ctx)` 之后取到的就不是快照了。所以 `domains.ts` 里 `noContract`，读面在这里手维护。
//   - `tool-registrations.contract.client.ts`：注册项读口（`vendor/patches` 放开的那一位）。生成物 `Tools`
//     已带同一个成员，销账见 `packages/agent/.agents/designs/20261113-能力层.md` 的「风险、已知限制与未决问题」5 与
//     上游债 `vendor/.agents/debts/20261203-等上游公开注册项读口.md`（等上游给公开读口）。
//   - `user-message-source.contract.ts`：user 消息 `source` 的窄面（`UserMessageSource`）。上游 `MessageSourceMap`
//     的合并点住上游包，扩展层既不引上游、也不许合并别人的接口，所以这里只给形状（`kind`）。
//   - `system-prompt-sections.ts`：两个约定小节名（**值**，上游按字符串匹配某一节）+ 字面量对齐守卫。
//   - `tool-call-id.contract.ts`：工具调用身份的品牌词汇（类型 `ToolCallId` + 判据 `isToolCallId` + 同名铸造
//     函数）。上游的铸造器住 `@deepseek-ai/dsh-llm` 包根，按值转出把上游运行时拖进契约面；生成器识别到
//     这个名字已在 `_internal/` 自声明，`llm.brand.ts` 因此不再重复转出它（`brandTakeoversOf`）。
//   - `tool-execute.contract.ts`：工具贡献的执行面（`ToolExecute`：只剩 `execute` 方法）与输出声明
//     （`ToolContributionOutput`）。没有上游出处——「本仓自造的工具贡献写法」；声明数据（名字 / 说明 /
//     参数表 / 输出）进 `@Tool(options)` 的参数，装饰器本体在包根（内部要调上游值 `defineTool`）。
//   - `events.ts`：`Events` 命名空间的转出壳（命名空间/内联转出生成器不保留）。
//
// 末段是**上游的类型转出**：它原先内联在 `index.ts` 里（`export type { … } from "…"`），生成器重写 `index.ts`
// 时只保留 `export * from "./x.ts"` 形态，内联转出会整段丢——搬到这里才活得过任意次生成。
export * from "./agent-scope.ts";
export * from "./agent-vocabulary.contract.ts";
export * from "./composition-vocabulary.contract.ts";
export * from "./events.ts";
export * from "./launch-environment.contract.client.ts";
export * from "./llm-vocabulary.contract.ts";
export * from "./system-prompt-sections.ts";
export * from "./tool-call-id.contract.ts";
export * from "./tool-execute.contract.ts";
export * from "./tool-registrations.contract.client.ts";
export * from "./user-message-source.contract.ts";
export type { SubagentPromptRequest, SubagentPromptRequestId } from "@deepseek-ai/dsh-subagent";
