// 判据：会话体（视图区）的座位是 `conversation.session` 的影子覆盖（缺省 0 的那一格上游是 `DefaultConversationViews`）；
// 位置键取自生成物（`conversation.session` / `conversation.view`）。
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { seatDeclarationOf, slotKeyOf } from "@morlay/zephyr-ui/contract";
import { ConversationSessionSeat } from "../conversation/conversation-session.seat.tsx";
import {
  ConversationSessionSlot,
  ConversationViewSlot,
} from "../slots/dsh-client-ui-conversation.slots.ts";

describe("会话体（视图区）的座位", () => {
  test("座位声明：影子 `conversation.session`（priority -1）", () => {
    const declaration = seatDeclarationOf(ConversationSessionSeat);
    expect(declaration?.position, "位置是 conversation.session").toBe(ConversationSessionSlot);
    expect(declaration?.priority, "影子优先级 -1（上游那一格缺省 0）").toBe(-1);
  });

  test("位置键与生成物一致（`conversation.session` 与它渲染的 `conversation.view`）", () => {
    expect(slotKeyOf(ConversationSessionSlot)).toBe("conversation.session");
    expect(slotKeyOf(ConversationViewSlot)).toBe("conversation.view");
  });
});
