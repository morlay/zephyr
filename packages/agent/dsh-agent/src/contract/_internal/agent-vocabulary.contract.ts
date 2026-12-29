// agent 面的**上游词汇**：契约签名与事件参数里出现的类型，不是 Context 服务，生成器产不出。
//
// 为什么集中在契约面：扩展层与 ui 面**只许引能力层的出口**（`packages/agent-ex/AGENTS.md` 判据②），
// 直接引 `@deepseek-ai/*` 会在扩展层收一条上游依赖边。一律 `export type`：擦除后不建运行期绑定，
// 契约面（两端共用）也就不会把上游运行时拖进浏览器闭包。

// 消息与内容块（`llm` 的纯类型面）。
export type {
  AssistantMessage,
  ContentBlock,
  MessageSource,
  UserMessage,
} from "@deepseek-ai/dsh-llm/types";

// 工具定义与工具步骤：`Tools` 契约的注册入参、`tools` 事件的载荷，以及 `systemPrompt.assemble` 收的
// `ToolStep`（上游 `ToolStep.capture` 造，值在包根 `src/index.ts`）。
export type { ToolDefinition, ToolStep } from "@deepseek-ai/dsh-tools";

// 工具贡献的词汇（`@Tool(options)` 的声明数据与 `ToolExecute` 要的那几样）：参数 / 输出的 schema DSL、装配位置与执行上下文。
export type {
  ParameterPropertySpec,
  ParameterSchemaSpec,
  ToolHostMode,
  ToolRunContext,
  ValueSchemaSpec,
} from "@deepseek-ai/dsh-tools";

// 系统提示词的装配词汇：`SystemPrompt` 契约的入参与小节形状。
export type {
  AssembleContext,
  AssembledContext,
  AssembledSection,
  PromptSectionOrderName,
} from "@deepseek-ai/dsh-system-prompt";

// agent 本体（上游 `Agent` 接口）、它的运行期选择（provider / model / 推理强度）与两步决策：
// `AgentEvents` 的载荷与投影状态（`agent/pre-step` 的 `PreStepDecision`、`agent/request-finish` 的
// `RequestFinishAction`——0.4 起取代 `agent/request-error` 的 `RequestErrorAction`）。
export type {
  Agent,
  ModelSelection,
  PreStepDecision,
  RequestFinishAction,
} from "@deepseek-ai/dsh-agent";
