// Agent Teams 的浏览器半：上游 `client-ui-agent-team` 经 `fromCordis` 接管。
//
// 它做三件事：注册 `agent-team` 字典、往 `conversation.chat.commandview` 挂团队命令行、把
// **模型菜单里的「启用智能体团队协作」开关**注册进 `conversation.input.model.options`（共享任务板在
// `conversation.session.panel.section` 的 `shared-tasks` 下）。**不重写组件**——上游那份照用。
//
// 它按名字读 `locale` / `slots` / `remote`（+ `remote.agentTeams`）。
//
// **`remote.agentTeams` 的挂载归装载行**：`AgentTeamsEndpointClient` 声明了这一组，descriptor 从契约上的
// `loadTypertRemote` 来。上游 `ctx.inject(['remote','remote.agentTeams'], …)` 按 cordis 服务名等这一面，
// 装载行挂上后那一块才激活；本行不自己 `$mount`。
import * as ClientUiAgentTeam from "@deepseek-ai/dsh-client-ui-agent-team/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/contract";

import { Locale, Slots } from "@morlay/zephyr-ui/contract";

/** 团队动作行（浏览器半）。 */
@Injectable()
export class AgentTeamUi extends fromCordis(ClientUiAgentTeam) {
  private readonly remote = inject(RemoteClient);

  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      remote: this.remote,
      slots: this.slots,
      locale: this.locale,
    });
  }
}
