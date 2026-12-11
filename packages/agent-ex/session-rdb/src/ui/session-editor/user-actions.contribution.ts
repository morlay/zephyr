// 「编辑 / 重试」的槽贡献：`conversation.chat.user-actions` 上的一行（上游给独立插件的那一格）。
//
// **不再替换** `conversation.chat.node` 的 `user` / `steering` 渲染：渲染、样式、时钟、复制都归上游，
// 这里只加两个动作按钮。槽位交的是消息身份（`UserActionOwnerProps.messageId`），与上游 `client-ui-rewind`
// 的撤回动作同一种说法——两套界面因此不会各算一套 seq。
import { inject } from "@morlay/zephyr";
import { Slot, SlotContribution } from "@morlay/zephyr-app/ui";
import { SessionEditorStore } from "./session-editor.store.ts";
import { UserActionsView } from "./user-actions.view.tsx";

@Slot({})
export class UserActionsContribution extends SlotContribution {
  private readonly editor = inject(SessionEditorStore);

  slotRegistrations() {
    const faceOf = (sessionId: string) => this.editor.faceOf(sessionId);
    return [
      {
        at: "conversation.chat.user-actions" as const,
        options: { id: "session-editor-actions", locale: "chat" as const, inject: faceOf },
        component: UserActionsView,
        inject: true,
      },
    ];
  }
}
