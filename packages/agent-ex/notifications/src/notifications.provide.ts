// 宿主半的**唯一装配入口**：通知服务 + 异步提问工具行 + 两条事件接线 + REST 端点行（`/api/notifications/v1`）。
//
// 只做 headless（不对外暴露 wire）的部署用 `provideNotifications(without(NotificationsEndpointDefault))` 剔掉端点行。
import { provide } from "@morlay/zephyr";
import { NotificationsEndpointDefault } from "@morlay/notifications/server";
import { AskUserTool, CloseUserQuestionsTool } from "./ask-user.tool.ts";
import { NotificationsBridge } from "./notifications-bridge.service.ts";
import { NotificationsDefault } from "./notifications.service.ts";

export const provideNotifications = provide([
  NotificationsDefault,
  AskUserTool,
  CloseUserQuestionsTool,
  NotificationsBridge,
  // `/api/notifications/v1` 的 REST 端点行在最后：它读上面几行提供的面（载体与网关是可选注入，
  // 没有 `/api` 载体的装配不挂路由、没有网关时审批组为空）。
  NotificationsEndpointDefault,
]);
