// notifications 的浏览器半装配：调用面（`NotificationsApi`）→ 系统通知 → 字典 → store → 轮询行 → 三个座位。
//
// 顺序 = 依赖：调用面与系统通知先（store 注入它们），字典在 store 之前（store 要取系统通知文案），
// 座位在最后（它们的 `onInit` 要注册到侧栏与 `main` 上）。
import { provide } from "@morlay/zephyr";
import { NotificationsApi } from "./notifications.api.ts";
import { NotificationsLocales } from "./notifications-locales.contribution.ts";
import { NotificationsPoller } from "./notifications-poller.ts";
import { NotificationsStore } from "./notifications.store.ts";
import { SystemNotifications } from "./system-notifications.ts";
import {
  NotificationsPanelSeat,
  NotificationsPanellistSeat,
  NotificationsUnreadBadgeSeat,
} from "./notifications.view.tsx";

// 侧栏的「通知」入口、入口上的未读计数、`main` 的通知面板（`/notifications`）；轮询行在后台拉列表并弹系统通知。
export const provideNotificationsUi = provide([
  // REST 调用面：baseURL 取 `ClientConnection` 的当前世代，fetch 可被用例替换。
  NotificationsApi,
  // Web Notifications（Electron 桌面同一套 API）：权限、请求权限、弹一条。
  SystemNotifications,
  // 字典必须是第一条注册：侧栏条目文案与系统通知文案都经它 bind。
  NotificationsLocales,
  // 缓存与失效、未读计数、系统通知去重都在 store：它只调 `NotificationsApi` 与 `SystemNotifications`。
  NotificationsStore,
  // 后台轮询：装上就拉一次，之后每 `POLL_INTERVAL_MS` 拉一次（系统通知不依赖面板是否打开）。
  NotificationsPoller,
  // 三个座位：侧栏入口、未读徽标、`main` 面板（后者的 `@PageRoute` 声明 `/notifications`）。
  NotificationsPanellistSeat,
  NotificationsUnreadBadgeSeat,
  NotificationsPanelSeat,
]);
