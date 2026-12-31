import { provide } from "@morlay/zephyr";
import {
  AttachmentSlots,
  ChatSlots,
  FileActionsSlots,
  MessageQuotesSlot,
  OpenInAppSlots,
  SecretMaskSlot,
  SubagentSlots,
  ViewTabLocales,
  ConversationSlots,
  ToolSlots,
  TrajectorySlot,
} from "./conversation/index.ts";
import {
  CommandUiSlot,
  FileReferencesEndpointClient,
  InputTriggerMenuSlot,
  InputTriggerSlot,
  ReferenceSlot,
} from "./input/index.ts";
import { SessionLayout } from "./session-layout.ts";
import {
  ConversationPageSeat,
  ConversationViewPageSeat,
} from "./conversation/conversation-page.seat.tsx";
import { ConversationSessionSeat } from "./conversation/conversation-session.seat.tsx";
import { ConversationSessionHeaderSeat } from "./conversation/conversation-session-header.seat.tsx";
import { ConversationShellStore } from "./conversation/conversation-shell.store.ts";
import { SubagentActivities } from "./conversation/subagent-activities.ts";
import { SubagentReadOnlySeat } from "./conversation/subagent-readonly.seat.tsx";
import { ToolResultsEndpointClient } from "./tool-results.endpoint.client.ts";
import { SessionStatusEndpointClient } from "./session-status.endpoint.client.ts";
import { SessionStatusSlots } from "./session-status-slots.ts";

/** 会话界面的**壳**：`ui-session` 行（产出 `uiSession`）。 */
export const provideSessionShell = provide([SessionLayout]);

/**
 * 未读标记那一行（产出 `uiSession:sessionStatus`）：要 `uiSession` 与 `remote:sessionStatus`。
 *
 * 客户端形态排在前：装载行扫到它才挂 `remote.sessionStatus`，而上游 `ui-session-status` 的 `apply` 里
 * `new SessionReadModel(ctx.remote.sessionStatus)` 紧接着读 `.follow`。
 */
export const provideSessionStatusUi = provide([SessionStatusEndpointClient, SessionStatusSlots]);

/** 会话界面：主视图、内容渲染、会话内各领域的卡片。 */
export const provideSessionSlots = provide([
  // 这两行往**菜单表**里注册条目（`contextMenus.register`），必须排在会话界面之前：
  // 界面里的 trigger 在渲染期就要 `resolve(target)`，排后面会拿到空表（右键菜单是个空壳），
  // 右上角的 Open In 按钮也注册不到 `conversation.session.header.utilities` 上。
  FileActionsSlots,
  OpenInAppSlots,
  ConversationSlots,
  // 会话页的座位（影子 `main` 的 `conversation` 键）：只为挂 `@PageRoute("/conversations/{id}")` 与 `scope`。
  ConversationPageSeat,
  // 会话子视图页的座位（`conversation-view` 键，`/conversations/{id}/{view}`，`strict` 校验 `view`）。
  ConversationViewPageSeat,
  // 会话壳的 store 与视图清单源（`conversation.session` 与 `conversation.session.header` 两格共用）。
  ConversationShellStore,
  // 会话体（视图区）的座位（影子 `conversation.session`）：视图 id 取地址 / store，`conversation.view` 按 `only` 渲染。
  ConversationSessionSeat,
  // 会话头部的座位（影子 `conversation.session.header`）：四个各域位置 + 视图 tab 行走 `Router.push`。
  ConversationSessionHeaderSeat,
  ToolSlots,
  AttachmentSlots,
  ChatSlots,
  // 选中引用：两个槽位（`conversation.chat.text-interaction` / `conversation.user.text.node`）都由
  // 上面那两行声明，所以排在 `ConversationSlots` / `ChatSlots` 之后。
  MessageQuotesSlot,
  SecretMaskSlot,
  // 子代理：字典行、会话面板的活动行（`sessionPanelActivities` 的 `subagents` 一节）与只读 composer 座位。
  // 活动行要排在 `SessionPanelSlots` 之后（`provideConversationUi()` 里 `provideSessionShellSlots()` 在本清单之前）。
  SubagentSlots,
  SubagentActivities,
  SubagentReadOnlySeat,
  // 视图 tab 的文案字典（会话头座位按视图 id 读它）。
  ViewTabLocales,
  // `toolResults` 组的客户端形态：上游 `ui-trajectory` 按 cordis 服务名读这一面，
  // 排在 `TrajectorySlot`（装的就是那一行）之前。
  ToolResultsEndpointClient,
  TrajectorySlot,
]);

/** 输入区：触发器与 `@` 引用（要会话界面各行之后）。附件上传运行时在 `@morlay/dsh-upload/ui`。 */
export const provideSessionInputSlots = provide([
  InputTriggerSlot,
  // 候选菜单那一行（旧 `ui-input-trigger`）：上游 `inputTriggers` 服务齐了才注册 slot，排在服务行之后。
  InputTriggerMenuSlot,
  // 命令 UI 行：`static inject` 的头一项是 `inputTriggers`，所以排在触发器之后。
  CommandUiSlot,
  // `@` 菜单的两个 remote 组（文件候选 / 会话候选）里，会话那一组的挂载在 `provideSessions()`
  // （`SessionReferenceEndpointClient`），文件那一组归这里——谁消费谁让它存在：消费者是同目录的
  // `ReferenceSlot`（上游 `ui-reference` 读 `ctx.remote.fileReferences.list`）。
  FileReferencesEndpointClient,
  ReferenceSlot,
]);
