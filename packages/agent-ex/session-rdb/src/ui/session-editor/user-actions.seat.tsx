// 「编辑 / 重试」两个动作各占 `conversation.chat.user-actions` 的一格（list 位置：一条注册 = 一个动作）。
//
// 座位只做三件事：`@Seat` 声明位置与条目身份、注入行为面与字典、把消息身份与动作面交给展示组件。
// 渲染归 `UserMessageAction`（`user-actions.view.tsx`），动作与 wire 归 `SessionEditorStore`；
// 槽位交的是消息身份（`UserActionOwnerProps.messageId`），与上游 `client-ui-rewind` 的撤回动作同一种说法。
import type { ReactNode } from "react";
import { inject } from "@morlay/zephyr";
import { ChatDictionary, ConversationChatUserActionsSlot } from "@morlay/dsh-conversation/ui";
import { Seat, SlotSeat, type SlotSeatProps } from "@morlay/zephyr-ui/contract";

import { SessionEditorLocales } from "./locales.ts";
import { SessionEditorStore } from "./session-editor.store.ts";
import { UserMessageAction, type UserActionMode } from "./user-actions.view.tsx";

// 两个动作的条目身份（`list` 位置的 id）：同一格里另一条是上游 `client-ui-rewind` 的撤回动作。
const EDIT_ACTION_ID = "session-editor-edit";
const RETRY_ACTION_ID = "session-editor-retry";

// 会话作用域的座位 props 带 `sessionId`（作用域 seats 撒在同一张平铺表上）：判过类型再取。
function sessionIdOf(props: unknown): string | undefined {
  if (typeof props !== "object" || props === null || !Object.hasOwn(props, "sessionId")) {
    return undefined;
  }
  const sessionId: unknown = Reflect.get(props, "sessionId");
  return typeof sessionId === "string" ? sessionId : undefined;
}

/** 一个动作座位的公共部分：注入与渲染；子类只给动作形态与条目身份。 */
abstract class UserActionSeat extends SlotSeat<typeof ConversationChatUserActionsSlot> {
  private readonly editor = inject(SessionEditorStore);

  private readonly locales = inject(SessionEditorLocales);

  protected abstract readonly action: UserActionMode;

  protected override seatLocale() {
    return ChatDictionary;
  }

  override renderSeat(props: SlotSeatProps<typeof ConversationChatUserActionsSlot>): ReactNode {
    const sessionId = sessionIdOf(props);
    if (sessionId === undefined) return null;
    return (
      <UserMessageAction
        messageId={String(props.messageId)}
        face={this.editor.faceOf(sessionId)}
        mode={this.action}
        t={this.locales.t()}
      />
    );
  }
}

/** 编辑：撤回这条消息并回填输入框。 */
@Seat(ConversationChatUserActionsSlot, { entry: { id: EDIT_ACTION_ID } })
export class EditMessageActionSeat extends UserActionSeat {
  protected override readonly action = "edit" as const;
}

/** 重试：撤回这条消息并把它的原文重放进去。 */
@Seat(ConversationChatUserActionsSlot, { entry: { id: RETRY_ACTION_ID } })
export class RetryTurnActionSeat extends UserActionSeat {
  protected override readonly action = "retry" as const;
}
