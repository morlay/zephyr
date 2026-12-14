import { provide } from "@morlay/zephyr";
import {
  AttachmentSlots,
  ChatSlots,
  FileActionsSlots,
  MessageQuotesSlot,
  OpenInAppSlots,
  SecretMaskSlot,
  SubagentSlots,
  ConversationSlots,
  ToolSlots,
  TrajectorySlot,
  WorkflowRunSlot,
} from "./conversation/index.ts";
import {
  CommandUiSlot,
  FileReferencesEndpointClient,
  InputTriggerSlot,
  ReferenceSlot,
} from "./input/index.ts";
import { SessionLayout } from "./session-layout.ts";
import { ToolResultsEndpointClient } from "./tool-results.endpoint.client.ts";
import { SessionStatusEndpointClient } from "./session-status.endpoint.client.ts";
import { SessionStatusSlots } from "./session-status-slots.ts";

/** 会话界面的**壳**：`ui-session` 行（产出 `uiSession`）。 */
export const provideSessionShell = provide([SessionLayout]);

/**
 * 未读标记那一行（产出 `uiSession.sessionStatus`）：要 `uiSession` 与 `remote.sessionStatus`。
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
  ToolSlots,
  AttachmentSlots,
  ChatSlots,
  // 选中引用：两个槽位（`conversation.chat.text-interaction` / `conversation.user.text.node`）都由
  // 上面那两行声明，所以排在 `ConversationSlots` / `ChatSlots` 之后。
  MessageQuotesSlot,
  SecretMaskSlot,
  SubagentSlots,
  // `toolResults` 组的客户端形态：上游 `ui-trajectory` 按 cordis 服务名读这一面，
  // 排在 `TrajectorySlot`（装的就是那一行）之前。
  ToolResultsEndpointClient,
  TrajectorySlot,
  WorkflowRunSlot,
]);

/** 输入区：触发器与 `@` 引用（要会话界面各行之后）。附件上传运行时在 `@morlay/dsh-upload/ui`。 */
export const provideSessionInputSlots = provide([
  InputTriggerSlot,
  // 命令 UI 行：`static inject` 的头一项是 `inputTriggers`，所以排在触发器之后。
  CommandUiSlot,
  // `@` 菜单的两个 remote 组（文件候选 / 会话候选）里，会话那一组的挂载在 `provideSessions()`
  // （`SessionReferenceEndpointClient`），文件那一组归这里——谁消费谁让它存在：消费者是同目录的
  // `ReferenceSlot`（上游 `ui-reference` 读 `ctx.remote.fileReferences.list`）。
  FileReferencesEndpointClient,
  ReferenceSlot,
]);
