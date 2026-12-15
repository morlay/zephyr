// 「编辑 / 重试」的槽贡献：`conversation.chat.user-actions` 上的一行（上游给独立插件的那一格）。
//
// **不再替换** `conversation.chat.node` 的 `user` / `steering` 渲染：渲染、样式、时钟、复制都归上游，
// 这里只加两个动作按钮。槽位交的是消息身份（`UserActionOwnerProps.messageId`），与上游 `client-ui-rewind`
// 的撤回动作同一种说法——两套界面因此不会各算一套 seq。
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { SlotRegistrar } from "@morlay/zephyr-ui/contract";
import { ChatDictionary, ConversationChatUserActionsSlot } from "@morlay/dsh-conversation/ui";

import { SessionEditorStore } from "./session-editor.store.ts";
import { UserActionsView } from "./user-actions.view.tsx";

/** 动作行的注册行：`conversation.chat.user-actions` 的一条注册（字典是上游 `chat`，业务面按会话给）。 */
@Injectable()
export class UserActionsContribution implements OnInit {
  private readonly editor = inject(SessionEditorStore);

  private readonly slots = inject(SlotRegistrar);

  onInit(ctx: Context): void {
    ctx.effect(
      () =>
        this.slots.register(ConversationChatUserActionsSlot, UserActionsView, {
          entry: { id: "session-editor-actions" },
          locale: ChatDictionary,
          inject: (sessionId: string) => this.editor.faceOf(sessionId),
        }),
      "sessionEditor: user-actions",
    );
  }
}
