// 对话管理页的座位与 nav 图标：管理页只占 `/conversations` 一条地址（会话地址归会话壳）；
// 页面本体走 `seatLoader()` 按需加载，地址的声明在座位这一份真源上（`@PageRoute`）。
//
// 字典由 `ConversationManagerLocales` 注册（同一 namespace 二次注册会抛），这里只读它绑定的翻译座。
import { Archive } from "@morlay/zephyr-ui";
import { PageRoute, Seat, SlotSeat, type SeatLoaderModule } from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/ui";
import { SidebarPanellistSlot } from "@morlay/dsh-conversation/ui";
import { inject } from "@morlay/zephyr";

import { ConversationManagerLocales } from "./conversation-manager-locales.contribution.ts";
import { ConversationManagerController } from "./conversation-manager.controller.ts";
import { PANEL_ID, PANEL_ORDER } from "./locales.ts";

/** 管理页：`main` 的 `conversations` 格，绑 `/conversations`（侧栏 nav 行挂的就是这一格）。 */
@Seat(MainSlot, { entry: { entry: "conversations" } })
@PageRoute("/conversations")
export class ConversationsPage extends SlotSeat<typeof MainSlot> {
  private readonly locales = inject(ConversationManagerLocales);

  private readonly controller = inject(ConversationManagerController);

  // 注入面就是页面的 props（字典座 + 动作面）。
  protected override seatInject(): object {
    return { t: this.locales.t(), ...this.controller.face };
  }

  // 页面 chunk 只在进入这一格时才请求：装配期注册的是加载壳，入口不静态拉页面本体。
  protected override seatLoader(): Promise<SeatLoaderModule> {
    return import("./conversation-manager-page.tsx").then((module) => ({
      default: module.ConversationManagerPage,
    }));
  }
}

// nav 图标只画字形：尺寸由 nav 行给，选中态由 nav 行的按钮承担。
function ConversationManagerIcon({ size }: { size?: number }) {
  return <Archive size={size ?? 20} strokeWidth={1.5} aria-hidden="true" />;
}

// nav 行：与主面板的管理页用同一个 id 成对注册（点击 nav 行时 layout 校验 main 里已有该 id）。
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
