// 判据：会话页的座位是 `main` 的 `conversation` 键的影子覆盖（缺省 0 的那一格上游是 `ConversationPanel`），
// 绑地址 `/conversations/{id}` 且把 `{id}` 投射到 `session` 作用域；并声明 `main.conversation` 子位置（渲染授权）。
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { pageRouteDeclarationOf, seatDeclarationOf } from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/ui";
import { ConversationPageSeat } from "../conversation/conversation-page.seat.tsx";

describe("会话页的座位（main 的 conversation 键）", () => {
  test("座位声明：影子 `conversation` 键（priority -1）", () => {
    const declaration = seatDeclarationOf(ConversationPageSeat);
    expect(declaration?.position, "位置是 main").toBe(MainSlot);
    expect(declaration?.entry?.entry, "条目键是 conversation").toBe("conversation");
    expect(declaration?.priority, "影子优先级 -1（上游那一格缺省 0）").toBe(-1);
  });

  test("页面路由声明：`/conversations/{id}`、`scope: session`、不是全局面板（右栏可见）", () => {
    const page = pageRouteDeclarationOf(ConversationPageSeat);
    expect(page, "@PageRoute 要标在座位类上").toBeDefined();
    expect(page?.path, "地址模式").toBe("/conversations/{id}");
    expect(page?.scope, "参数值投射到 session 作用域").toBe("session");
    expect(
      page?.activePanel,
      "会话页等价于无全局面板（`selectPanel(null)`）：不标它右栏被判为被全局面板挡着",
    ).toBe("none");
  });
});
