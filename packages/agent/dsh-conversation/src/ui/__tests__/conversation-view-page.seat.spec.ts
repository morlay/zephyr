// 判据：会话子视图页的座位是 `main` 的 `conversation-view` 键的页面类，与 `ConversationPageSeat` 共用同一会话壳；
// 路由 `/conversations/{id}/{view}`：`scope` 是 `session`、`strict` 开（未注册的 `view` 未匹配，运行时判据由
// zephyr-ui 的 `router-session-resource.spec.dom.tsx` 钉）、`slots` 关联是 `conversation.view` 的 `param: "view"`。
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { pageRouteDeclarationOf, seatDeclarationOf } from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/ui";
import {
  ConversationPageSeat,
  ConversationPanelSeat,
  ConversationViewPageSeat,
} from "../conversation/conversation-page.seat.tsx";
import { ConversationViewSlot } from "../slots/dsh-client-ui-conversation.slots.ts";

describe("会话子视图页的座位（main 的 conversation-view 键）", () => {
  test("座位声明：`conversation-view` 键，与会话页同一个基类（共用一个会话壳）", () => {
    const declaration = seatDeclarationOf(ConversationViewPageSeat);
    expect(declaration?.position, "位置是 main").toBe(MainSlot);
    expect(declaration?.entry?.entry, "条目键是 conversation-view").toBe("conversation-view");
    expect(
      Object.getPrototypeOf(ConversationViewPageSeat),
      "与 ConversationPageSeat 共用同一基类",
    ).toBe(ConversationPanelSeat);
    expect(Object.getPrototypeOf(ConversationPageSeat)).toBe(ConversationPanelSeat);
  });

  test("页面路由声明：`/conversations/{id}/{view}`、`scope: session`、`strict`、`slots` 的 `param: view`", () => {
    const page = pageRouteDeclarationOf(ConversationViewPageSeat);
    expect(page, "@PageRoute 要标在座位类上").toBeDefined();
    expect(page?.path, "地址模式").toBe("/conversations/{id}/{view}");
    expect(page?.scope, "参数值投射到 session 作用域").toBe("session");
    expect(page?.strict, "view 段走严格校验").toBe(true);
    expect(page?.activePanel, "会话的子视图页也不是全局面板（右栏可见）").toBe("none");
    expect(page?.slots, "slots 关联只声明 conversation.view 一格").toEqual([
      { position: ConversationViewSlot, param: "view" },
    ]);
  });
});
