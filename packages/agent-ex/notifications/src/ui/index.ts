// notifications 的浏览器半（`@morlay/notifications/ui`）：REST 调用面、系统通知封装、store、轮询行、
// 字典与三个座位（侧栏入口 / 未读徽标 / `main` 面板），以及装配入口。
export { NotificationsApi } from "./notifications.api.ts";
export {
  NotificationsStore,
  sortNotifications,
  summaryOf,
  unreadCountOf,
} from "./notifications.store.ts";
export {
  SystemNotifications,
  type NotificationCtor,
  type NotificationHandle,
  type NotificationPermissionState,
} from "./system-notifications.ts";
export { NotificationsPoller, POLL_INTERVAL_MS } from "./notifications-poller.ts";
export {
  NotificationsLocales,
  type NotificationsTranslate,
} from "./notifications-locales.contribution.ts";
export { LOCALE_NS, en, zh, type NotificationsLocaleKey } from "./locales.ts";
export { PANEL_ID, PANEL_ORDER, PANEL_PATH } from "./notifications.panel.ts";
export {
  NotificationsPanelSeat,
  NotificationsPanellistSeat,
  NotificationsUnreadBadge,
  NotificationsUnreadBadgeSeat,
} from "./notifications.view.tsx";
export {
  NotificationsPanelBody,
  type NotificationsPanelProps,
} from "./notifications-panel.view.tsx";
export {
  messageOf,
  type NotificationAnswerItem,
  type NotificationQuestion,
  type NotificationsSnapshot,
  type NotificationsStoreFace,
} from "./view-props.ts";
export { provideNotificationsUi } from "./notifications.provide.ts";
