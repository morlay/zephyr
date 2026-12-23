# @morlay/dsh-agent-team

Agent Teams 的宿主行与工具集：接管上游 `TeamService`（服务名 `agentTeams`）与它那套团队工具，让 Lead 能派发队友、
共享任务板并等待结果。

## 安装

```sh
pnpm add @morlay/dsh-agent-team
```

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideAgentTeam } from "@morlay/dsh-agent-team/server";

await bootstrapApplication({ providers: [...provideAgentTeam()] });
```

`provideAgentTeam()` 给两行：`TeamServiceDefault`（团队服务：成员、任务板、消息）与 `ToolAgentTeam`（模型面那套工具）。

## 配置

- **`defaultEnabled`** _boolean_（缺省 `false`）：`configure(TeamServiceDefault, { defaultEnabled: true })` 让每个新会话自动写 `team/mode { enabled: true }`（团队模式默认开）；已有会话的开关不变。
- **团队工具按成员身份装** _自动_：工具行在 `agent/created` 上判「这个 agent 是不是 Team 成员」，没加入团队的会话不会有团队工具。
- **普通子代理不动**：上游 `subagent` / `subagent_fork` 本包不禁。
- **依赖** _依赖表（上游名 → 令牌）_：服务行要 `agents` / `tools` / `systemPrompt` 与 `agentTeams` 组的契约 `AgentTeamsEndpoint`（服务名 `agentTeams`，descriptor 写在该行上）。

## 对外入口

1. `./server`：`provideAgentTeam()` 与 `TeamServiceDefault`。
2. `.`（包根）：工具行 `ToolAgentTeam`。
3. `./ui`：Agent Teams 的浏览器行；`./contract` / `./endpoint`：契约与端点契约（`AgentTeams` / `AgentTeamsEndpoint`）。
4. 端点组：`agentTeams`。
5. 模型面工具：`send_message` / `list_agents` / `wait_agent` / `interrupt_agent` / `team_task_*`；派生队友用上游 `subagent` / `subagent_fork`。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
