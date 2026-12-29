// 通知在界面上的三个座位：侧栏的「通知」入口（`sidebar.panellist`）、入口上的未读计数（`sidebar.panellist.trailing`），
// 以及 `main` 的通知面板（`@PageRoute("/notifications")`，侧栏点条目经 `layout.selectPanel(id)` 切到它）。
//
// 侧栏条目只放字形：尺寸由侧栏给，选中态由侧栏按钮承担；计数徽标是非交互内容（上游 `sidebar.panellist.trailing`）。
import { useSyncExternalStore, type ReactNode } from "react";
import { inject } from "@morlay/zephyr";
import { StateDot, VisuallyHidden } from "@morlay/zephyr-ui";
import { PageRoute, Seat, SlotSeat, type SlotSeatProps } from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/ui";
import { SidebarPanellistSlot, SidebarPanellistTrailingSlot } from "@morlay/dsh-conversation/ui";
import { UiWorkspaceClient } from "@morlay/dsh-conversation/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { NotificationsLocales } from "./notifications-locales.contribution.ts";
import { NotificationsPanelBody } from "./notifications-panel.view.tsx";
import { PANEL_ID, PANEL_ORDER, PANEL_PATH } from "./notifications.panel.ts";
import { NotificationsStore, unreadCountOf } from "./notifications.store.ts";
import type { NotificationsStoreFace } from "./view-props.ts";

/**
 * 侧栏「通知」条目的图标（内联字形：只画轮廓，颜色跟 `currentColor` 走）。
 * @param props - 侧栏给的图标尺寸。
 * @returns 图标元素。
 */
function NotificationsPanelIcon({ size }: { readonly size?: number }): ReactNode {
  return (
    <svg
      width={size ?? 18}
      height={size ?? 18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-role="notifications-icon"
    >
      <path d="M12 3a6 6 0 0 0-6 6v4.2L4.2 16h15.6L18 13.2V9a6 6 0 0 0-6-6Z" />
      <path d="M9.6 19a2.4 2.4 0 0 0 4.8 0" />
    </svg>
  );
}

/**
 * 入口上的未读标记：数 = 未读条目数（提问与审批同一个口径），0 时什么也不渲染。
 *
 * 画的是原版侧栏「待回答」那一档的点（`StateDot` 的 `warning` 档：琥珀黄，10px 槽 / 6px 圆），
 * 不画胶囊数字——侧栏行的 trailing 槽自己给 flex 居中对齐（上游 `SidebarRoot.module.css` 的 `.panelTrailing`），
 * 这里只把点与一句可访问性文字摆进去（数字视觉隐藏，读屏照旧能念出来）。
 * @param props - store 面（容器注入真实现，用例给替身）。
 * @returns 未读标记元素，或计数为 0 时的 `null`。
 */
export function NotificationsUnreadBadge({
  store,
}: {
  readonly store: NotificationsStoreFace;
}): ReactNode {
  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.snapshot(),
  );
  const count = unreadCountOf(snapshot);
  if (count === 0) return null;
  return (
    <span data-role="notifications-unread-badge">
      <StateDot state="warning" />
      <VisuallyHidden>{String(count)}</VisuallyHidden>
    </span>
  );
}

/** 侧栏「通知」入口：点它由侧栏走 `layout.selectPanel("notifications")` 切到 `main` 那一格。 */
@Seat(SidebarPanellistSlot, { entry: { id: PANEL_ID, order: PANEL_ORDER } })
export class NotificationsPanellistSeat extends SlotSeat<typeof SidebarPanellistSlot> {
  private readonly locales = inject(NotificationsLocales);

  /** @returns 侧栏面板行的图标组件。 */
  protected override seatComponent() {
    return NotificationsPanelIcon;
  }

  /** @returns 面板行的条目：id（与 `main` 那格同一个）、位次与文案。 */
  protected override seatEntry() {
    return { id: PANEL_ID, order: PANEL_ORDER, label: () => this.locales.t()("panel") };
  }
}

/** 通知入口上的未读计数（`sidebar.panellist.trailing` 的那一格，按同一个 id 配对）。 */
@Seat(SidebarPanellistTrailingSlot, { entry: { id: PANEL_ID } })
export class NotificationsUnreadBadgeSeat extends SlotSeat<typeof SidebarPanellistTrailingSlot> {
  private readonly store = inject(NotificationsStore);

  override renderSeat(_props: SlotSeatProps<typeof SidebarPanellistTrailingSlot>): ReactNode {
    return <NotificationsUnreadBadge store={this.store} />;
  }
}

/** 通知面板（`main` 一格，地址 `/notifications`）：一条 `items` 列表（提问 / 审批同列）+ 问卷表单 + 审批决定。 */
@Seat(MainSlot, { entry: { entry: PANEL_ID } })
@PageRoute(PANEL_PATH)
export class NotificationsPanelSeat extends SlotSeat<typeof MainSlot> {
  private readonly store = inject(NotificationsStore);

  private readonly locales = inject(NotificationsLocales);

  /** 会话导航面（可选：不装工作区行时没有「打开会话」的去处，按钮不渲染）。 */
  private readonly workspace = inject.optional(UiWorkspaceClient);

  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    const workspace = this.workspace;
    return (
      <NotificationsPanelBody
        store={this.store}
        t={this.locales.t()}
        onOpenSession={
          workspace === undefined
            ? undefined
            : (sessionId: string) => {
                workspace.openSession(SessionId(sessionId));
              }
        }
      />
    );
  }
}

