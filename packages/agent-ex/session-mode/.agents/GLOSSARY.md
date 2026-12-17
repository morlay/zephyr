# session-mode

会话模式、工具说明分组与提示词通道的定义处；会话界面与装配面取值（消费）。

## 术语

### 会话模式

**会话模式（mode）**：
一份数据（人格 + 工具 / 技能 / policy 名单 + 注入开关），按会话在宿主侧收口。

**模式配置**：
模式的完整数据形状，与 `<AppEnv.dataDir>/modes/<id>.toml` 同构。

### 工具说明分组

**常驻组**：
落单工具合并成的 `base` 组，以及没有同前缀伙伴的组。

**按需组**：
多个工具组成的组：共享一个上游 `guidance.section` 的（子代理族、每个 MCP server）、手工表归到 `subagent` 的协作工具（`list_agents` / `interrupt_agent` / `team_task_*` 等）、MCP 资源工具的 `mcp` 组（跟随 `mcp:*`），或同前缀（去掉最后一段）≥ 2 个工具的（如 `timeline_*` → `timeline`）。

**常驻签名块**：
按步送达的一条 `<system-reminder>` 消息：常驻组的 TS 签名与按需组清单。

### 提示词通道

**提示词通道**：
本包对 system prompt 与按步注入的改写面（`ContextAssembler`）。

**语言提醒**：
模型输出非中文时按步注入的一条提醒消息。
