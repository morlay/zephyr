// `notifications` 组的 REST 契约：基路径 `/api/notifications/v1`，六个操作（列表 / 作答 / 忽略 / 关闭 / 已读 / 决定）。
//
// 两端共用同一份声明：宿主侧实现它（`server/notifications.endpoint.ts`，`onInit` 里 `ApiRouter.attach`），
// 浏览器侧按它消费（`ui/notifications.api.ts` 的 `apiClient(NotificationsEndpoint, ...)`）。
//
// 列表是**一条** `items`（`kind` 判别：提问条目与审批条目同列）；作答 / 忽略 / 关闭只对提问条目有效，
// 决定只对审批条目有效（结算那条挂起的转发请求）。
import { ApiGroup, ApiRoute, Content, Param, type ApiResult } from "@morlay/zephyr-app/api";
import { z } from "zod";
import {
  ApprovalDecisionBodySchema,
  NotificationAnswerBodySchema,
  NotificationItemSchema,
  NotificationsListValueSchema,
  type ApprovalDecisionBody,
  type NotificationAnswerBody,
  type NotificationItem,
  type NotificationsListValue,
} from "./notifications-shapes.ts";
import {
  NotificationNotAnswerable,
  NotificationNotDecidable,
  NotificationNotFound,
} from "./notifications-errors.ts";

// 一条通知的身份（wire 上是裸字符串，宿主侧铸成 `NotificationId` 品牌）。
const ITEM_ID = z.string();

// `notifications` 组：通知列表 / 作答 / 忽略 / 关闭 / 已读 / 决定。
// 每个方法的 operationId 就是方法名，也是浏览器 `apiClient` 上的键。
@ApiGroup("notifications", "v1", {
  summary: "统一消息中心",
  description: "通知条目（提问 / 审批，`kind` 判别）的列表、作答 / 忽略 / 关闭 / 已读与审批决定。",
})
export abstract class NotificationsEndpoint {
  // 一条 `items` 列表：提问条目（未答优先、时间倒序）与审批条目（挂起在前）同列。
  @ApiRoute({
    method: "GET",
    path: "/items",
    summary: "通知条目列表",
    input: {},
    output: Content.Json(NotificationsListValueSchema),
  })
  async list(_params: {}): Promise<ApiResult<NotificationsListValue>> {
    throw new Error("GET /items：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 回答一条提问通知（在线直投原会话，离线排队等补投）。
  @ApiRoute({
    method: "POST",
    path: "/items/{itemId}/answer",
    summary: "回答提问通知",
    input: { itemId: Param.Path(ITEM_ID), body: Content.Json(NotificationAnswerBodySchema) },
    output: Content.Json(NotificationItemSchema),
    errors: [NotificationNotFound, NotificationNotAnswerable],
  })
  async answer(_params: {
    itemId: string;
    body: NotificationAnswerBody;
  }): Promise<ApiResult<NotificationItem>> {
    throw new Error("POST /items/{itemId}/answer：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 忽略一条提问通知：不再提示，仍可答。
  @ApiRoute({
    method: "POST",
    path: "/items/{itemId}/ignore",
    summary: "忽略提问通知",
    input: { itemId: Param.Path(ITEM_ID) },
    output: Content.Json(NotificationItemSchema),
    errors: [NotificationNotFound, NotificationNotAnswerable],
  })
  async ignore(_params: { itemId: string }): Promise<ApiResult<NotificationItem>> {
    throw new Error("POST /items/{itemId}/ignore：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 关闭一条提问通知：不再接受回答（模型撤回未答问题走的也是这条路）。
  @ApiRoute({
    method: "POST",
    path: "/items/{itemId}/close",
    summary: "关闭提问通知",
    input: { itemId: Param.Path(ITEM_ID) },
    output: Content.Json(NotificationItemSchema),
    errors: [NotificationNotFound, NotificationNotAnswerable],
  })
  async close(_params: { itemId: string }): Promise<ApiResult<NotificationItem>> {
    throw new Error("POST /items/{itemId}/close：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 标记已读（两种 kind 同一个口径）。
  @ApiRoute({
    method: "POST",
    path: "/items/{itemId}/read",
    summary: "标记通知已读",
    input: { itemId: Param.Path(ITEM_ID) },
    output: Content.Json(NotificationItemSchema),
    errors: [NotificationNotFound],
  })
  async read(_params: { itemId: string }): Promise<ApiResult<NotificationItem>> {
    throw new Error("POST /items/{itemId}/read：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 决定一条挂起的审批：批准一次或拒绝（结算那条挂起的转发请求；条目转 `approved` / `rejected` 并标已读）。
  @ApiRoute({
    method: "POST",
    path: "/items/{itemId}/decide",
    summary: "决定一条挂起的审批",
    input: { itemId: Param.Path(ITEM_ID), body: Content.Json(ApprovalDecisionBodySchema) },
    output: Content.Empty(),
    errors: [NotificationNotFound, NotificationNotDecidable],
  })
  async decide(_params: { itemId: string; body: ApprovalDecisionBody }): Promise<ApiResult<void>> {
    throw new Error("POST /items/{itemId}/decide：契约类未实现（宿主侧要在子类里实现它）");
  }
}
