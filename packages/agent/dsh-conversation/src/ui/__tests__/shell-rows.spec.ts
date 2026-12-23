// 判据：会话壳的清单里**装**会话面板（上游 `ui-session-panel` 的原版 `SessionPanel`，`conversation.chat.aside` 的 occupant），
// 且不再有自写的子代理卡片座位（`SubagentAsideSeat` 已删：那个 `single` 位置只能有一个 occupant）。
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { provideSessionShellSlots } from "../shell/index.ts";
import { provideSessionSlots } from "../session-ui.provide.ts";

/**
 * 清单里每个类条目的类名（`provide([...])` 里直接写类名的那几条）。
 * @returns 类名清单。
 */
function rowNamesOf(): readonly string[] {
  return provideSessionShellSlots().flatMap((entry) =>
    typeof entry === "function" ? [entry.name] : [],
  );
}

describe("会话壳的行清单", () => {
  test("含会话面板那一行（`ui-session-panel`）", () => {
    expect(rowNamesOf(), "会话面板是 `conversation.chat.aside` 的原版 occupant").toContain(
      "SessionPanelSlots",
    );
  });

  test("会话界面清单里没有自写的子代理卡片座位（`conversation.chat.aside` 只有上游面板一个 occupant）", () => {
    const rows = provideSessionSlots().flatMap((entry) =>
      typeof entry === "function" ? [entry.name] : [],
    );
    expect(
      rows.some((name) => name.includes("SubagentAside")),
      "自写卡片已删",
    ).toBe(false);
  });

  test("左右栏骨架与会话树仍在", () => {
    expect(rowNamesOf()).toContain("SidebarSlots");
    expect(rowNamesOf()).toContain("WorkspaceSlots");
    expect(rowNamesOf()).toContain("RightbarSeats");
  });
});
