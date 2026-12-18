// `agentTeams` 组的**宿主行**：上游 `TeamService`（服务名 `agentTeams`）经 `fromCordis` 接管。
//
// 上游是 experimental 包，我们不 fork——直接 `fromCordis` 接管，换实现时只改这一处。
// `TeamService` 是 cordis `Service` 子类（`super(ctx, 'agentTeams')`），由这一行 `mount` 时 `new` 出来。
//
// 文件名跟着组名走（判据守「组名 → 三个面的文件名」这条映射）：组是 `agentTeams`，所以这一份叫
// `agent-teams.endpoint.ts`。工具行（`ToolAgentTeam`）与清单留在 `team.service.ts` / `agent-team.provide.ts`。
//
// 组名从契约继承（`@RemoteGroup()` 不写名字）：`fromCordis` 的第一参就是契约，令牌与组名都从它来。
import { TeamService } from "@deepseek-ai/dsh-agent-team";
import { Agents, Subagents } from "@morlay/dsh-agent/contract";
import { Sessions, SessionProjections } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { AgentTeamsEndpoint } from "@morlay/dsh-agent-team/endpoint";

/**
 * `agentTeams` 服务：上游 `TeamService` 经 `fromCordis` 接管。
 *
 * 五件依赖都由装配面显式交进去（`mount` 的 deps）：上游按 `this.ctx.<name>` 严格读，
 * 名字对不上时读到 `undefined` 然后在运行期炸。
 */
@RemoteGroup()
@Injectable()
export class TeamServiceDefault extends fromCordis(AgentTeamsEndpoint, TeamService, {
  deps: {
    agents: Agents,
    sessions: Sessions,
    sessionPersistence: SessionPersistence,
    sessionProjections: SessionProjections,
    subagents: Subagents,
  },
}) {
  /**
   * 行配置：`configure(TeamServiceDefault, { defaultEnabled: true })` 让每个新会话自动写
   * `team/mode { enabled: true }`（透传给上游 `TeamService` 的同名配置；缺省 false，与上游一致）。
   */
  static Config(input?: { readonly defaultEnabled?: boolean }): {
    readonly defaultEnabled: boolean;
  } {
    return { defaultEnabled: input?.defaultEnabled ?? false };
  }
}
