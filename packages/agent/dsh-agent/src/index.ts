// agent 的包根：**骨架**（契约 + 默认实现）与**headless 装配**。
//
// 分层：root 是 headless（契约 + 默认实现 + `provideAgent()`）；`./server` 只放 wire（端点实现 +
// 带远端的装配）；`./ui`（若有）只放浏览器面。测试因此能按层跑：headless → + server → + ui。
// **循环期的实现在 `@morlay/dsh-agent-loop`**：一轮里的执行器、检查点、工具输出与调用策略、
// 子代理派生都归它；这里只留"agent 是什么"以及边界声明（`@McpClient`）。
// 包根**不聚合** `./contract`（跨面转出会把宿主实现拖进浏览器 bundle）：契约走 `@morlay/dsh-agent/contract`。

/** headless 装配：目录 / 模型 / 提示词 / 工具注册表（不带 wire）。 */
export { provideAgent } from "./agent.provide.ts";
// 工作目录行经 `./server` 的 `provideAgentServer()` 装：包根不转出装配函数；换值 `configure(WorkingDirectoryDefault, { defaultDirectory })`。
// `working_directory` 工具行随上游 `tool-working-directory` 包一起下线（0.2.3：模型不再改目录，
// 改由宿主侧 `ctx.workingDirectory.set` / SDK `setWorkingDirectory`）。

// 上游 agent 的**值**（宿主侧用）：`assembleContextFor`（装配上下文的纯函数）、
// `modelSelectionProjectionDefinition`（模型选择的投影定义，是数据）与 `agentEvents`（事件表）。
// 契约面只出类型，值在这里——契约面两端共用，一条上游值边就把上游运行时拖进浏览器半。
export {
  agentEvents,
  assembleContextFor,
  modelSelectionProjectionDefinition,
} from "@deepseek-ai/dsh-agent";

// 工具面的两个**纯函数**：造工具定义（`defineTool`）与投影成模型 schema（`projectToolSchema`）。
// `ToolCallId` 也不在这里：类型与值同在契约面（`contract/_internal/tool-call-id.contract.ts`，同一个出口）。
export { defineTool, projectToolSchema } from "@deepseek-ai/dsh-tools";
// 工具步骤：`systemPrompt.assemble` 收 `ToolStep`，它的 `capture` 造实例（上游值在 `./pipeline` 子路径，
// 包根只出 `ToolStep` 类型——类型转出在契约面）。
export { ToolStep } from "@deepseek-ai/dsh-tools/pipeline";

// 上游 llm 的**失败码与造消息的纯函数**：宿主侧判「上下文超窗」与拼历史时用。
// 类型（`StreamChunk` / `LlmFailure` …）仍在契约面（`contract/_internal/llm-vocabulary.contract.ts`）。
// `createAssistantMessage` 与上游同名同形：`source` 是固定的 `{ kind: "model", … }`（`provider` / `model` /
// `replayState` 透传），没有需要放宽的形状，直接转出。
export {
  AssistantStreamAccumulator,
  BlockAssembler,
  CONTEXT_WINDOW_EXCEEDED_CODE,
  createAssistantMessage,
  createDeveloperMessage,
  createMessage,
  createToolResultMessage,
} from "@deepseek-ai/dsh-llm";
// 第四个造消息的纯函数走 `./user-message.ts`：`source` 收本仓自己的 kind（契约面的 `UserMessageSource`），
// 上游那个泛型只认 `MessageSourceMap`。见该文件头注。
export * from "./user-message.ts";

// preset 组合的**装配清单**（上游 `dsh-agent-preset-registry` 的默认导出）。装配面按它装 preset 行。
export { default as AgentPresets } from "@deepseek-ai/dsh-agent-preset-registry";

// MCP 客户端行的声明面（`@McpClient`）：装饰器实现，要上游 `dsh-mcp-client` 的运行时，所以住包根而不是
// 契约面（`contract/index.ts` 里有同一句说明）。
export * from "./mcp-client.decorator.ts";

// 工具贡献的登记装饰器（`@Tool(options)` 与它的声明数据 `ToolOptions`）：要上游值（`defineTool`），住包根；
// 契约面的 `ToolExecute` / `ToolContributionOutput` 是它的声明面。
export * from "./tool.decorator.ts";

// 工具调用身份的品牌词汇（`ToolCallId` 的类型、判据 `isToolCallId` 与铸造函数）：**住契约面**
// （`contract/_internal/tool-call-id.contract.ts`），包根不出——`@morlay/dsh-agent/contract` 一个出口就够，
// 两端共用。生成器识别到 `_internal/` 已自声明这个名字，`contract/llm.brand.ts` 不再重复转出它。

// 上游 system-prompt 的三个**纯渲染函数**（宿主侧拼提示词与 runtime context 用；前端不用值，只要类型）。
export {
  renderContextSections,
  renderContextSnapshot,
  renderPrompt,
} from "@deepseek-ai/dsh-system-prompt";

// 上游 scope 的四个**纯函数**（作用域身份要两端同一套实现）：值是宿主侧的，契约面只出类型。
export { bindScopeParent, createScope, scopeOf, scopeTarget } from "@deepseek-ai/dsh-scope";

// 上游 llm 的词（`StreamChunk` / `UserMessage` / 模型发现那三个）**不再在这里转出**：
// home 是契约面（`contract/llm.contract.ts` / `contract/_internal/llm-vocabulary.contract.ts`）。
// **宿主值面**（`LlmAdapter` / `MessageId`）会加载上游运行时，仍只出在 `./server`；`ToolCallId` 的值
// 已在契约面自声明（`contract/_internal/tool-call-id.contract.ts`），不引上游运行时。

// per-agent 装配契约（02 会并入本包）。
// 包根**不聚合** `./contract`（跨面转出会把宿主实现拖进浏览器 bundle）：契约走 `@morlay/dsh-agent/contract`。

// 骨架的**默认实现**（随包根导出；`./server` 只有 wire 与装配）。
export * from "./agent-directory.service.ts";
export * from "./agent-default-model.service.ts";
export * from "./launch-environment.service.ts";
export * from "./llm.service.ts";
// 模型来源的配置行（与 agent 骨架是两件事：一个是域骨架、一个是「用哪家模型」的部署配置）。
export { provideLlmProviders } from "./llm-providers.provide.ts";
export * from "./llm-retry.service.ts";
export * from "./system-prompt.service.ts";
export * from "./timer.service.ts";
export * from "./tool-registry.service.ts";
export * from "./tool-registrations.service.ts";

// per-agent 装配的默认实现（装行能力）：随包根导出，装配面把它放进骨架清单。
export * from "./agent-scope.ts";

// 骨架实现：子代理注册表、MCP 资源、LLM API 扩展注册表、工作目录。
export * from "./subagent-registry.service.ts";
export * from "./mcp-resources.service.ts";
export * from "./deepseek-llm-api-extensions.service.ts";
export * from "./working-directory.service.ts";
// LLM provider 的**配置行**（两家 provider：DeepSeek API key / pi-ai）：属 agent 的装配。
export { LlmDeepseek } from "./llm-deepseek.service.ts";
export { LlmPiAi } from "./llm-pi-ai.service.ts";
