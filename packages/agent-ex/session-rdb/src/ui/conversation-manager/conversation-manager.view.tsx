// 会话管理页的座位与 nav 图标：管理页只占 `/conversations` 一条地址（会话地址归会话壳）；
// 页面本体走 `seatLoader()` 按需加载，地址的声明在座位这一份真源上（`@PageRoute`）。
//
// 字典由 `ConversationManagerLocales` 注册（同一 namespace 二次注册会抛），这里只读它绑定的翻译座。
// 「会话 / 统计」两个视图的真源是地址：`/conversations` 是会话（这条 `@PageRoute` 声明的）、
// `/conversations/stats` 是统计（`ConversationsStatsRoute` 登记到同一个 `main` 键的第二条地址）。
// 路由面由 `ConversationsRouterLink` 在装配期填进盒子（它排在座位之后，于是路由行也排在座位之后），
// 座位只把盒子的读口交给页面。
import { Archive } from "lucide-react";
import { PageRoute, Seat, SlotSeat, type SeatLoaderModule } from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/ui";
import { SidebarPanellistSlot } from "@morlay/dsh-conversation/ui";
import { inject } from "@morlay/zephyr";

import { ConversationManagerLocales } from "./conversation-manager-locales.contribution.ts";
import { ConversationManagerController } from "./conversation-manager.controller.ts";
import { ConversationsRouterBox, SESSIONS_PATH } from "./conversation-manager.route.ts";
import { PANEL_ID, PANEL_ORDER } from "./locales.ts";

/** 管理页：`main` 的 `conversations` 格，绑 `/conversations`（侧栏 nav 行挂的就是这一格）。 */
@Seat(MainSlot, { entry: { entry: "conversations" } })
@PageRoute(SESSIONS_PATH)
export class ConversationsPage extends SlotSeat<typeof MainSlot> {
  private readonly locales = inject(ConversationManagerLocales);

  private readonly controller = inject(ConversationManagerController);

  // 路由面的盒子（无依赖）：路由桥在 `onInit` 里把路由面填进去（见 conversation-manager.route.ts）。
  private readonly routes = inject(ConversationsRouterBox);

  // 注入面就是页面的 props（字典座 + 动作面 + 路由面读口）。
  protected override seatInject(): object {
    const routes = this.routes;
    const face = this.controller.face;
    return {
      t: this.locales.t(),
      ...face,
      // 路由桥的 `onInit` 晚于本座位的 `onInit`：这里给的是**渲染时**读盒子的属性，
      // 不是装配期拍下的快照（否则页面永远拿到 `undefined`、tab 退化成不写地址）。
      get route() {
        return routes.route;
      },
    };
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
