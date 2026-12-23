// 判据：会话头部的座位是 `conversation.session.header` 的影子覆盖（缺省 0 的那一格上游是 `ConversationSessionHeader`）；
// 位置键取自生成物；tab 点击的地址：会话 id 取「地址 param `id` ?? 当前会话 id」（地址还在 `/` 时前者没有）。
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { seatDeclarationOf, slotKeyOf } from "@morlay/zephyr-ui/contract";
import {
  ConversationSessionHeaderSeat,
  viewAddressOf,
} from "../conversation/conversation-session-header.seat.tsx";
import { ConversationSessionHeaderSlot } from "../slots/dsh-client-ui-conversation.slots.ts";

describe("会话头部的座位", () => {
  test("座位声明：影子 `conversation.session.header`（priority -1）", () => {
    const declaration = seatDeclarationOf(ConversationSessionHeaderSeat);
    expect(declaration?.position, "位置是 conversation.session.header").toBe(
      ConversationSessionHeaderSlot,
    );
    expect(declaration?.priority, "影子优先级 -1（上游那一格缺省 0）").toBe(-1);
  });

  test("位置键与生成物一致", () => {
    expect(slotKeyOf(ConversationSessionHeaderSlot)).toBe("conversation.session.header");
  });

  // 地址里已经有会话参数时以地址为准：`/conversations/{id}` 的 id 优先于当前会话。
  test("tab 地址：地址里有 `id` 用它，默认视图不写段", () => {
    expect(viewAddressOf("trajectory", "s-1", "s-2")).toBe("/conversations/s-1/trajectory");
    expect(viewAddressOf("chat", "s-1", "s-2"), "默认视图回 /conversations/{id}").toBe(
      "/conversations/s-1",
    );
  });

  // 地址还在 `/`（或侧栏点击后反向投影没落地）：没有 `id`，用当前会话 id 兜住，tab 点击照样能推。
  test("tab 地址：地址没有 `id` 时用当前会话 id（`/` 与反向投影未落地）", () => {
    expect(viewAddressOf("trajectory", undefined, "s-2")).toBe("/conversations/s-2/trajectory");
    expect(viewAddressOf("chat", undefined, "s-2")).toBe("/conversations/s-2");
  });

  test("tab 地址：两处都拿不到会话 id 时不推地址", () => {
    expect(viewAddressOf("trajectory", undefined, undefined)).toBeUndefined();
    expect(viewAddressOf("chat", "", undefined)).toBeUndefined();
  });
});
