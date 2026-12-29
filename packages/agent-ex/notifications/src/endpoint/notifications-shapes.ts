// `notifications` 组的形状：一条 `items` 列表（`kind` 判别的两种条目）、作答与决定的请求体，以及它们的 zod schema。
//
// 接口是两端共用面（宿主实现与浏览器半读它），schema 是 wire 面（`@ApiRoute` 的 body / output、openapi 导出、
// 严格解析都读它）。类型直接由 schema 的输出派生：`@ApiRoute` 对「schema 输出 ↔ 方法返回类型」做双向相等校验，
// 两份手写迟早漂。与 `/contract` 的 `NotificationRecord` 同形——那边是宿主端口的形状（id 是品牌），这里是 wire。
import type { ApprovalDecision } from "@morlay/notifications/contract";
import { z } from "zod";

/** 一道问题的选项。 */
export const NotificationOptionSchema = z.object({
  label: z.string(),
  description: z.string().optional(),
});

/** 一道问题（问卷里的一题）。 */
export const NotificationQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  header: z.string().optional(),
  options: z.array(NotificationOptionSchema).readonly().optional(),
  multiSelect: z.boolean().optional(),
});

/** 一道题的答案（与上游 `user-questions` 的答案形状一致）。 */
export const NotificationAnswerItemSchema = z.object({
  id: z.string(),
  selected: z.array(z.string()).readonly(),
  custom: z.string().optional(),
});

/** 提问条目的状态：待答 / 已答 / 用户跳过（新输入）/ 忽略 / 关闭。 */
export const QuestionNotificationStateSchema = z.enum([
  "pending",
  "answered",
  "skipped",
  "ignored",
  "closed",
]);

/** 审批条目的状态：待批 / 已批准 / 已拒绝 / 过期（挂起随进程或取消消失）。 */
export const ApprovalNotificationStateSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "expired",
]);

/** 用户能给出的审批决定（与 `/contract` 的 `ApprovalDecision` 同一联合）。 */
export const ApprovalDecisionSchema = z.enum(["allowed-once", "rejected"]);

// 两种条目都有的通用字段。
const baseFields = {
  id: z.string(),
  sessionId: z.string(),
  workspaceId: z.string().optional(),
  workspaceTitle: z.string().optional(),
  createdAt: z.number(),
  read: z.boolean(),
};

/** wire 上的一条提问通知（`id` 就是上游 `callId`）。 */
export const QuestionNotificationItemSchema = z.object({
  ...baseFields,
  kind: z.literal("question"),
  state: QuestionNotificationStateSchema,
  questions: z.array(NotificationQuestionSchema).readonly(),
  answers: z.array(NotificationAnswerItemSchema).readonly().optional(),
  pendingAnswer: z.array(NotificationAnswerItemSchema).readonly().optional(),
});

/** 决定目标：挂起请求的身份（agent + 事件名，可点名工具调用）。 */
export const PendingApprovalTargetSchema = z.object({
  agentId: z.string(),
  event: z.string(),
  callId: z.string().optional(),
});

/** wire 上的一条审批通知（`id` = `approval:<approval/asked 的 id>`）。 */
export const ApprovalNotificationItemSchema = z.object({
  ...baseFields,
  kind: z.literal("approval"),
  state: ApprovalNotificationStateSchema,
  toolName: z.string(),
  callId: z.string().optional(),
  reason: z.string().optional(),
  target: PendingApprovalTargetSchema,
  decision: ApprovalDecisionSchema.optional(),
});

/** wire 上的一条通知条目（`kind` 判别）。 */
export const NotificationItemSchema = z.discriminatedUnion("kind", [
  QuestionNotificationItemSchema,
  ApprovalNotificationItemSchema,
]);

/** `GET /items` 的响应：一条 `items` 列表（两种 kind 同列，未答 / 未读优先、时间倒序由客户端排）。 */
export const NotificationsListValueSchema = z.object({
  items: z.array(NotificationItemSchema).readonly(),
});

/** 作答的请求体。 */
export const NotificationAnswerBodySchema = z.object({
  answers: z.array(NotificationAnswerItemSchema).readonly(),
});

/** 决定一条挂起审批的请求体。 */
export const ApprovalDecisionBodySchema = z.object({
  decision: ApprovalDecisionSchema,
});

/** wire 上的一条通知条目。 */
export type NotificationItem = z.output<typeof NotificationItemSchema>;

/** wire 上的一条提问通知。 */
export type QuestionNotificationItem = z.output<typeof QuestionNotificationItemSchema>;

/** wire 上的一条审批通知。 */
export type ApprovalNotificationItem = z.output<typeof ApprovalNotificationItemSchema>;

/** 一条通知条目的状态（两种 kind 的并集）。 */
export type NotificationItemState = NotificationItem["state"];

/** `GET /items` 的响应。 */
export type NotificationsListValue = z.output<typeof NotificationsListValueSchema>;

/** 作答的请求体。 */
export type NotificationAnswerBody = z.output<typeof NotificationAnswerBodySchema>;

/** 决定一条挂起审批的请求体。 */
export type ApprovalDecisionBody = z.output<typeof ApprovalDecisionBodySchema>;

/** 审批决定（与 `/contract` 的 `ApprovalDecision` 同一联合）。 */
export type { ApprovalDecision };
