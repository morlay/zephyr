# @morlay/dsh-agent

agent 的运行时骨架：会话与 agent 的注册表、LLM 调用、系统提示词与工具注册表（agent loop 在 `@morlay/dsh-agent-loop`）。

## 安装

```sh
pnpm add @morlay/dsh-agent
```

## 快速上手

```ts
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { provideAgent, provideLlmProviders } from "@morlay/dsh-agent";

await bootstrapApplication({ providers: [...provideAgent(), ...provideLlmProviders()] });
```

其余域从这里取契约，不复制实现；本包不拥有装配清单。

## 配置

- **`WorkingDirectory.defaultDirectory`** _起始目录_：不给时取 `AppEnv.defaultWorkingDirectory`；要另给值就 `provideAgentServer(configure(WorkingDirectoryDefault, { defaultDirectory }))`。
- **LLM provider** _两行_：DeepSeek API key（`llm-deepseek-api-key`）与 pi-ai（`llm-pi-ai`）各一行，设置项由 `@Setting` 声明；配置来自三层：schema 默认 → 装配层（`configure`） → 用户层（`<dataDir>/settings.toml`）。
- **密钥不进行 config** _profile_：profile 里只放引用（`apiKeyEnv`），值在请求期由凭证服务或启动环境解析。
- **`headers` 支持环境引用** _profile_：`Authorization: "Bearer ${OLLAMA_API_KEY}"`；`LlmPiAi` 在挂载前按启动环境快照解析，取不到的引用会把那个头摘掉，而不是发半截值。

## 对外入口

1. `.`（包根）：`provideAgent()`、`provideLlmProviders()`，七个契约的默认实现（`AgentDirectoryDefault` / `ToolRegistryDefault` / …），工具贡献的登记装饰器 `@Tool(options)` 与它的声明数据 `ToolOptions`（行类写 `execute` 方法；装配期按行的 scope 注册、卸载撤销）。
2. `./contract`：七个契约令牌——`Agents` / `Llm` / `SystemPrompt` / `Tools` / `AgentDefaultModel` / `LaunchEnvironment` / `WorkingDirectory`；per-agent 装配的声明面（`@AgentScoped()` / `AgentScopedRows`）、工具贡献的执行面 `ToolExecute` 与输出声明 `ToolContributionOutput`、工具词汇（`ParameterSchemaSpec` / `ValueSchemaSpec` / `ToolHostMode` / `ToolRunContext`），以及工具调用身份 `ToolCallId`——**类型与值同一个出口**（`isToolCallId` / `ToolCallId(字符串)`）。
3. `./server`：`provideAgentServer()`（骨架 + `llm` / `agentPresets` / 工作目录三条线上行）、三条行的端点实现（`LlmEndpointDefault` / `SubagentsEndpointDefault` / `AgentPresetsEndpointRow`），以及上游 llm 的宿主值面（`LlmAdapter` / `MessageId` / `ToolCallId`，同形转出给宿主侧）；`./ui`：浏览器侧的端点客户端；`./endpoint`：端点的形状。
4. `./testing`：测试夹具。

## 兼容性与要求

- 上游：`dsh >= 0.4.1-alpha.1 < 0.4.2`（`engines`）。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
