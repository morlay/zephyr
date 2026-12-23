// 会话面板（上游 `ui-session-panel` 的 client 行）：**面板就是上游原版**——Chat 视图 aside 层（`conversation.chat.aside`，
// single / session，只能一个 occupant）里浮出的那张卡，位置与样式照原版（右侧 gutter、正文让位、停在输入区之上）。
//
// 它自带「环境」一节（`EnvironmentSection` + `ProjectRow`，读 `remote.$host`）与**活动分区**：`apply` 里发布
// `sessionPanelActivities`，各域往它注册自己的活动源——子智能体（本仓 `SubagentActivities`，`id: 'subagents'`，
// order 200）、团队任务（`AgentTeamUi`，`shared-tasks`）、后台任务（`JobListSlots`，`background-jobs`）；面板按
// 活动 id 排成各节（状态图标、名称、相对时间、箭头都由上游 `ActivitySection` 摆）。它还注册 `conversation.session.panel.fold`
// / `.details` 两个 Factory、会话头部的开关（`conversation.session.header.utilities` 的 `session-panel`）与面板本身。
//
// 上游的 `export const inject` 是 `['slots', 'locale', 'remote', 'uiResponsive']`：`uiResponsive` 是响应式行（组件读的
// `useMediaQuery` / `useMobile` 由它发布，这里只负责按序交出去）。
import * as UiSessionPanelPlugin from "@deepseek-ai/dsh-client-ui-session-panel/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { Locale, Slots, UiResponsiveClient } from "@morlay/zephyr-ui/contract";

/** 会话面板行（浏览器半）：`conversation.chat.aside` 的面板 occupant，发布 `sessionPanelActivities`。 */
@Injectable()
export class SessionPanelSlots extends fromCordis(UiSessionPanelPlugin, {
  deps: { slots: Slots, locale: Locale, remote: RemoteClient, uiResponsive: UiResponsiveClient },
}) {}
