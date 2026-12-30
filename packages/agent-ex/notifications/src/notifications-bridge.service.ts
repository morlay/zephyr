// 通知中心的四条事件接线：
// - 用户**直接新输入**（`session/event` 的 `user/message`，且是用户自己发的而不是 `user-question-reply`）
//   → 该会话的待答提问按跳过 settle（`skipSession`）；
// - 审批挂起（`session/event` 的 `approval/asked`）→ 落一条待批审批条目（`recordApproval`）；
// - 审批结算（`session/event` 的 `approval/decided`）→ 把条目转成结果态（`settleApproval`）；
// - 原会话回到 live（`agent/created`，含 resume）→ 补投离线时排队的答案（`redeliver`）。
//
// 事件是**类**不是字符串：都是行上的 `EventEmitter` 字段（带 `$`），框架在 `bindEvents` 里把它们绑到
// 这一行的 ctx 上，`onInit` 里直接 `.on(...)`。`user/message` 在会话事件联合里（类型化收窄）；两个审批
// 审计事件来自上游 `user-approval` 的 module augmentation（扩展层零上游 import，本包程序看不到那两个
// 成员），按运行期形状读类型与 data。
import { inject, Injectable, Logger, type OnInit } from "@morlay/zephyr";
import { AgentEvents, ToolCallId } from "@morlay/dsh-agent/contract";
import { SessionEvents, type SessionId } from "@morlay/dsh-session/contract";
import { Notifications, type ApprovalOutcome } from "@morlay/notifications/contract";

/** 会话日志里的审批审计事件（上游 `ApprovalService.request` 成对 append）。 */
const APPROVAL_ASKED = "approval/asked";

const APPROVAL_DECIDED = "approval/decided";

const OUTCOMES: ReadonlySet<string> = new Set([
  "allowed-once",
  "rejected",
  "cancelled",
  "unavailable",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isApprovalOutcome(value: unknown): value is ApprovalOutcome {
  return typeof value === "string" && OUTCOMES.has(value);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Injectable()
export class NotificationsBridge implements OnInit {
  private readonly notifications = inject(Notifications);

  private readonly logger = inject.optional(Logger);

  /** 会话事件（字段事件，绑这一行的 ctx）：跳过、审批挂起落条目、审批结算。 */
  readonly sessionEvent$ = new SessionEvents.SessionEvent();

  /** agent 起来（字段事件，绑这一行的 ctx）：原会话回到 live 时补投离线答案。 */
  readonly created$ = new AgentEvents.AgentCreated();

  onInit(): void {
    this.sessionEvent$.on((session, event) => {
      // 只有用户自己发的消息算「跳过」（提问的回复是 `user-question-reply`，不算新输入）。
      if (event.type === "user/message") {
        if (event.data.source.kind !== "user") return;
        this.act(
          () => this.notifications.skipSession(session.id),
          `跳过 ${session.id} 的待答问题失败`,
        );
        return;
      }
      this.approvalEvent(session.id, event);
    });
    this.created$.on(({ agent }) => {
      this.act(
        () => this.notifications.redeliver(agent.session.id),
        `补投 ${agent.session.id} 的离线答案失败`,
      );
    });
  }

  // 审批审计事件：按运行期形状读（见文件头注释）。
  private approvalEvent(sessionId: SessionId, event: unknown): void {
    const row: unknown = event;
    if (!isRecord(row)) return;
    const data: unknown = row.data;
    if (!isRecord(data)) return;
    if (row.type === APPROVAL_ASKED) {
      if (typeof data.id !== "string" || typeof data.toolName !== "string") return;
      const asked = {
        approvalId: data.id,
        toolName: data.toolName,
        ...(typeof data.callId === "string" ? { callId: ToolCallId(data.callId) } : {}),
        ...(typeof data.reason === "string" ? { reason: data.reason } : {}),
      };
      this.act(
        () => this.notifications.recordApproval(sessionId, asked),
        `登记 ${sessionId} 的审批条目失败`,
      );
      return;
    }
    if (row.type !== APPROVAL_DECIDED || typeof data.id !== "string") return;
    const outcome = data.outcome;
    if (!isApprovalOutcome(outcome)) return;
    const approvalId = data.id;
    this.act(
      () => this.notifications.settleApproval(sessionId, approvalId, outcome),
      `结算 ${sessionId} 的审批条目失败`,
    );
  }

  // 事件回调不 await：失败只记一条告警（事件发布方是会话 append，不能让它等一个通知写入）。
  private act(action: () => Promise<unknown>, failure: string): void {
    void action().catch((error: unknown) => {
      this.logger?.warn(`notifications: ${failure}：${messageOf(error)}`);
    });
  }
}
