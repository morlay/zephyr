// 对话管理页的视图与 nav 图标：座位声明占哪个位置，视图只写 `renderSeat()`。
//
// 字典由 `ConversationManagerLocales` 注册（同一 namespace 二次注册会抛），这里只读它绑定的翻译座。
import type { ReactNode } from "react";
import { IconArchiveOutlineRegular } from "@morlay/zephyr-ui";
import { Seat, SlotSeat } from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/ui";
import { SidebarPanellistSlot } from "@morlay/dsh-conversation/ui";
import { inject } from "@morlay/zephyr";

import { ConversationManagerLocales } from "./conversation-manager-locales.contribution.ts";
import { ConversationManagerController } from "./conversation-manager.controller.ts";
import { ConversationManagerPage } from "./conversation-manager-page.tsx";
import { PANEL_ID, PANEL_ORDER } from "./locales.ts";

/** 页面视图：读装配进来的控制器，渲染页面本体。 */
@Seat(MainSlot, { entry: { entry: "conversations" } })
export class ConversationManagerPageView extends SlotSeat<typeof MainSlot> {
  private readonly locales = inject(ConversationManagerLocales);

  private readonly controller = inject(ConversationManagerController);

  override renderSeat(): ReactNode {
    return <ConversationManagerPage t={this.locales.t()} {...this.controller.face} />;
  }
}

// nav 图标只画字形：尺寸由 nav 行给，选中态由 nav 行的按钮承担。
function ConversationManagerIcon({ size }: { size?: number }): ReactNode {
  return <IconArchiveOutlineRegular size={size} />;
}

// nav 行：与主面板用同一个 id 成对注册（点击 nav 行时 layout 校验 main 里已有该 id）。
@Seat(SidebarPanellistSlot, { entry: { id: PANEL_ID, order: PANEL_ORDER } })
export class ConversationManagerPanellistContribution extends SlotSeat<
  typeof SidebarPanellistSlot
> {
  private readonly locales = inject(ConversationManagerLocales);

  protected override seatComponent() {
    return ConversationManagerIcon;
  }

  protected override seatEntry() {
    return { id: PANEL_ID, order: PANEL_ORDER, label: () => this.locales.t()("panel") };
  }
}
