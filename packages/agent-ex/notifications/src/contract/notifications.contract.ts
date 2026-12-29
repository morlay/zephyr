// 通知中心的端口：通知条目（提问 / 审批两种 kind）的读写、状态机与决定都在这里。
//
// 通知不是上游投影的别名：投影与审批审计事件里都没有已读 / 忽略 / 关闭，也不能跨会话列举；
// 本端口只描述「一条通知条目 + 它的状态」——提问的回答投递仍走上游 `userQuestions.answer`，
// 审批的结算走网关里那条挂起请求（`approval-settlement`）。
import { Injectable } from "@morlay/zephyr";
import type { ToolCallId } from "@morlay/dsh-agent/contract";
import type { SessionId } from "@morlay/dsh-session/contract";
import type { WorkspaceId } from "@morlay/dsh-workspace/contract";
import type { NotificationId } from "./notification-identity.ts";

export { isNotificationId, NotificationId } from "./notification-identity.ts";

/** 一道问题的选项。 */
export interface NotificationOption {
  readonly label: string;
  readonly description?: string;
}

/** 一道问题（问卷里的一题）。 */
export interface NotificationQuestion {
  readonly id: string;
  readonly question: string;
  readonly header?: string;
  readonly options?: readonly NotificationOption[];
  readonly multiSelect?: boolean;
}

/** 一道题的答案（与上游 `user-questions` 的答案形状一致）。 */
export interface NotificationAnswerItem {
  readonly id: string;
  readonly selected: readonly string[];
  readonly custom?: string;
}

/** 通知条目的种类：提问（问题批）或审批（挂起的 `approval/request`）。 */
export type NotificationKind = "question" | "approval";

/** 提问条目的状态：待答 / 已答 / 用户跳过（新输入）/ 忽略 / 关闭。 */
export type QuestionNotificationState = "pending" | "answered" | "skipped" | "ignored" | "closed";

/** 审批条目的状态：待批 / 已批准 / 已拒绝 / 过期（挂起随进程或取消消失）。 */
export type ApprovalNotificationState = "pending" | "approved" | "rejected" | "expired";

/** 一条通知条目的状态（两种 kind 的并集；按 `kind` 区分该看哪一半）。 */
export type NotificationState = QuestionNotificationState | ApprovalNotificationState;

/** 用户能给出的审批决定（上游 `ApprovalOutcome` 里可交互的两档）。 */
export type ApprovalDecision = "allowed-once" | "rejected";

/** 审批请求的结算结果（会话日志 `approval/decided` 的 outcome）。 */
export type ApprovalOutcome = ApprovalDecision | "cancelled" | "unavailable";

/** 审批挂起的转发事件名（名单里 approval 类只有这一种）。 */
export const APPROVAL_REQUEST_EVENT = "approval/request";

/** 一条挂起审批的身份：哪个 agent 的哪个挂起事件，必要时点名工具调用。 */
export interface PendingApprovalTarget {
  /** 挂起事件归属的 agent（上游 `Agent.id` 就是 `SessionId`）。 */
  readonly agentId: SessionId;
  /** 挂起的转发事件名（`approval/request`）。 */
  readonly event: string;
  /** 被决定的工具调用 id（同一个 agent 有多条挂起时用来点名）。 */
  readonly callId?: ToolCallId;
}

/** `approval/asked` 审计事件的可读信息（`Approval.request` 挂起时写进会话日志）。 */
export interface ApprovalAsked {
  /** 审批请求 id（`approval/asked` 的 `id`，同一条 asked / decided 成对的身份）。 */
  readonly approvalId: string;
  readonly toolName: string;
  readonly callId?: ToolCallId;
  readonly reason?: string;
}

/** 通知条目的通用字段（两种 kind 都有）。 */
export interface NotificationBase {
  readonly id: NotificationId;
  readonly sessionId: SessionId;
  /** 宿主按会话解析出的工作区（拿不到就不写；面板归「其他」）。 */
  readonly workspaceId?: WorkspaceId;
  readonly workspaceTitle?: string;
  readonly createdAt: number;
  readonly read: boolean;
  readonly state: NotificationState;
}

/** 一条提问通知（问题批）：`id` 的值就是上游 `callId`。 */
export interface QuestionNotification extends NotificationBase {
  readonly kind: "question";
  readonly state: QuestionNotificationState;
  readonly questions: readonly NotificationQuestion[];
  /** 已答时用户给出的答案。 */
  readonly answers?: readonly NotificationAnswerItem[];
  /** 离线作答还没投到原会话的答案（原会话 resume 后补投）。 */
  readonly pendingAnswer?: readonly NotificationAnswerItem[];
}

/** 一条审批通知：`id` = `approval:<approval/asked 的 id>`。 */
export interface ApprovalNotification extends NotificationBase {
  readonly kind: "approval";
  readonly state: ApprovalNotificationState;
  readonly toolName: string;
  readonly callId?: ToolCallId;
  readonly reason?: string;
  /** 决定目标：拿它找网关里那条挂起请求。 */
  readonly target: PendingApprovalTarget;
  /** 已决定时的结果（`approved` / `rejected`）；过期与被取消没有。 */
  readonly decision?: ApprovalDecision;
}

/** 一条通知条目（`kind` 判别）。 */
export type NotificationRecord = QuestionNotification | ApprovalNotification;

/** 通知中心的端口（服务名 `notifications`）。 */
@Injectable({ name: "notifications" })
export abstract class Notifications {
  /** 登记一条新的待答提问通知（工具执行时调）；`id` 就是上游 `callId`。 */
  abstract record(
    sessionId: SessionId,
    id: ToolCallId,
    questions: readonly NotificationQuestion[],
  ): Promise<QuestionNotification>;

  /** 审批挂起时登记一条待批审批通知（`approval/asked`）；同一条重放幂等。 */
  abstract recordApproval(
    sessionId: SessionId,
    asked: ApprovalAsked,
  ): Promise<ApprovalNotification>;

  /** 列出全部通知条目（新建在前；先与网关挂起项对账）。 */
  abstract list(): Promise<readonly NotificationRecord[]>;

  /** 回答一条提问通知：原会话在线就直接投递，离线就排队等补投。 */
  abstract answer(
    id: NotificationId,
    answers: readonly NotificationAnswerItem[],
  ): Promise<QuestionNotification>;

  /** 忽略一条提问通知：不再提示，仍可答。 */
  abstract ignore(id: NotificationId): Promise<QuestionNotification>;

  /** 关闭一条提问通知：模型撤回一个未答问题（全跳过 settle 投影）。 */
  abstract close(id: NotificationId): Promise<QuestionNotification>;

  /** 标记已读（两种 kind 同一个口径）。 */
  abstract markRead(id: NotificationId): Promise<NotificationRecord>;

  /** 用户直接新输入：该会话的待答提问通知全部按跳过 settle。 */
  abstract skipSession(sessionId: SessionId): Promise<void>;

  /** 原会话回到 live（resume / 新建 agent）时补投离线答案。 */
  abstract redeliver(sessionId: SessionId): Promise<void>;

  /** 决定一条挂起的审批通知：结算网关里那条转发请求，条目转 `approved` / `rejected` 并标已读。 */
  abstract decide(id: NotificationId, decision: ApprovalDecision): Promise<ApprovalNotification>;

  /** 审批结算（会话日志 `approval/decided`）：把条目转成结果态（会话卡应答 / 取消 / 不可用都走这里）。 */
  abstract settleApproval(
    sessionId: SessionId,
    approvalId: string,
    outcome: ApprovalOutcome,
  ): Promise<void>;

  /** 与网关现存挂起项对账：挂起已不在的待批条目标过期，缺工作区的补解析。 */
  abstract reconcile(): Promise<void>;
}
