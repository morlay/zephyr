// Agent Teams 的**工具行**：上游 `tool-agent-team` 经 `fromCordis` 接管。
//
// `tool-agent-team` 是**函数插件**（`export function apply`），注册 `send_message` / `list_agents` /
// `wait_agent` / `interrupt_agent` / `team_task_*` 那一套；派生队友用上游 `subagent` / `subagent_fork`
// （`spawn_teammate` 在 v0.2.1-rc.2 已移除）。
//
// 工具**按会话**注册：上游 `apply` 在 `agent/created` 上判断这个 agent 是不是 Team 成员，是才装工具。
// 宿主能力服务（`extends fromCordis(<非端点契约>)`）归**包根**；端点实现跟着组名走，在
// `server/agent-teams.endpoint.ts`。
import * as ToolAgentTeamPlugin from "@deepseek-ai/dsh-tool-agent-team";
import { Agents, SystemPrompt, Tools } from "@morlay/dsh-agent/contract";
import { AgentTeamsEndpoint } from "@morlay/dsh-agent-team/endpoint";
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

/**
 * 团队工具行：上游 `tool-agent-team` 经 `fromCordis` 接管。
 *
 * 四件依赖里 `agentTeams` 是**端点契约**（`AgentTeamsEndpoint`，由 `TeamServiceDefault` 兑现；装配顺序保证
 * 它已经 mount 过，注入拿到的是上游实例而不是适配行空壳）；`tools` / `systemPrompt` 是本仓契约。
 */
@Injectable()
export class ToolAgentTeam extends fromCordis(ToolAgentTeamPlugin) {
  private readonly agents = inject(Agents);

  private readonly teams = inject(AgentTeamsEndpoint);

  private readonly tools = inject(Tools);

  private readonly systemPrompt = inject(SystemPrompt);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      agents: this.agents,
      agentTeams: this.teams,
      tools: this.tools,
      systemPrompt: this.systemPrompt,
    });
  }
}
