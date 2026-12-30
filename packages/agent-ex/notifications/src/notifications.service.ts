// 通知中心的实现：通知条目（提问 / 审批两种 kind）的状态机 + 回答投递（在线）/ 排队（离线）+ 跳过与补投
// + 审批条目的写入 / 决定 / 结算 / 对账 + 工作区解析。
//
// 提问的投递走上游 `userQuestions.answer`（答案写成用户消息、`agent.steer` 进原会话、投影 settle）；
// 审批的结算走网关里那条挂起的转发请求（`pendingApprovalHandles`）；本类只做「条目状态 ↔ 时机」的编排。
import { inject, Injectable, Logger } from "@morlay/zephyr";
import { Agents, ToolCallId, type Agent } from "@morlay/dsh-agent/contract";
import { Sessions, type SessionId } from "@morlay/dsh-session/contract";
import { StorageDomain } from "@morlay/dsh-storage/contract";
import { UserQuestions } from "@morlay/dsh-permission/contract";
import { WorkspaceRegistry, type WorkspaceId } from "@morlay/dsh-workspace/contract";
import { TypertGateway } from "@morlay/zephyr-app/contract";
import {
  APPROVAL_REQUEST_EVENT,
  NotificationId,
  Notifications,
  type ApprovalAsked,
  type ApprovalDecision,
  type ApprovalNotification,
  type ApprovalOutcome,
  type NotificationAnswerItem,
  type NotificationQuestion,
  type NotificationRecord,
  type PendingApprovalTarget,
  type QuestionNotification,
} from "@morlay/notifications/contract";
import { pendingApprovalHandles, type PendingApprovalHandle } from "@morlay/notifications/server";
import { NotificationStore } from "./notifications-store.ts";

/** 审批条目的身份：`approval:<approval/asked 的 id>`（审批请求 id 全局唯一，条目身份稳定）。 */
function approvalNotificationIdOf(approvalId: string): NotificationId {
  return NotificationId(`approval:${approvalId}`);
}

function isPendingApproval(record: NotificationRecord): record is ApprovalNotification {
  return record.kind === "approval" && record.state === "pending";
}

/** 一条待批审批条目的 target 与一枚挂起句柄是不是同一条（agent + 事件；条目点名了才比 callId）。 */
function sameTarget(entry: PendingApprovalTarget, handle: PendingApprovalTarget): boolean {
  if (entry.agentId !== handle.agentId || entry.event !== handle.event) return false;
  return entry.callId === undefined || entry.callId === handle.callId;
}

/** 点名了工具调用的条目要精确匹配（agent + 事件 + callId 都相同）。 */
function sameExactTarget(entry: PendingApprovalTarget, handle: PendingApprovalTarget): boolean {
  return (
    entry.agentId === handle.agentId &&
    entry.event === handle.event &&
    entry.callId === handle.callId
  );
}

/**
 * 给待批审批条目配挂起句柄：点名了 `callId` 的精确匹配；没点名的按创建时间顺序取同 agent + 同事件的下一枚
 * 未用句柄（网关挂起项与 `approval/asked` 都是时间序，两边顺序天然一致）。
 * @param entries - 待批审批条目。
 * @param handles - 网关现存挂起项句柄。
 * @returns 条目 id → 句柄（配不上的条目不在表里）。
 */
function pairApprovalHandles(
  entries: readonly ApprovalNotification[],
  handles: readonly PendingApprovalHandle[],
): ReadonlyMap<NotificationId, PendingApprovalHandle> {
  const used = new Set<PendingApprovalHandle>();
  const pairs = new Map<NotificationId, PendingApprovalHandle>();
  for (const entry of entries) {
    if (entry.target.callId === undefined) continue;
    const handle = handles.find(
      (candidate) => !used.has(candidate) && sameExactTarget(entry.target, candidate.target),
    );
    if (handle === undefined) continue;
    used.add(handle);
    pairs.set(entry.id, handle);
  }
  const rest = entries
    .filter((entry) => entry.target.callId === undefined)
    .sort((left, right) => left.createdAt - right.createdAt);
  for (const entry of rest) {
    const handle = handles.find(
      (candidate) => !used.has(candidate) && sameTarget(entry.target, candidate.target),
    );
    if (handle === undefined) continue;
    used.add(handle);
    pairs.set(entry.id, handle);
  }
  return pairs;
}

/** `approval/decided` 的 outcome → 条目的结果态；已经是对应结果态时 `undefined`（幂等不写）。 */
function outcomeTransition(
  record: ApprovalNotification,
  outcome: ApprovalOutcome,
):
  | { readonly state: ApprovalNotification["state"]; readonly decision?: ApprovalDecision }
  | undefined {
  if (outcome === "allowed-once") {
    if (record.state === "approved" && record.decision === "allowed-once") return undefined;
    return { state: "approved", decision: "allowed-once" };
  }
  if (outcome === "rejected") {
    if (record.state === "rejected" && record.decision === "rejected") return undefined;
    return { state: "rejected", decision: "rejected" };
  }
  // 取消 / 不可用：已决定或已过期的条目不动。
  if (record.state === "approved" || record.state === "rejected" || record.state === "expired") {
    return undefined;
  }
  return { state: "expired" };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 工作区两个字段（拿不到就是空对象：不写字段，面板归「其他」）。 */
type WorkspaceFields = { readonly workspaceId?: WorkspaceId; readonly workspaceTitle?: string };

@Injectable()
export class NotificationsDefault extends Notifications {
  private readonly questions = inject(UserQuestions);

  private readonly agents = inject(Agents);

  private readonly storage = inject.optional(StorageDomain);

  private readonly logger = inject.optional(Logger);

  private readonly gateway = inject.optional(TypertGateway);

  private readonly sessions = inject.optional(Sessions);

  private readonly workspaces = inject.optional(WorkspaceRegistry);

  /** 注入回填之后（`onInit`）才有值：构造里读注入拿到的是占位。 */
  private store: NotificationStore | undefined;

  onInit(): void {
    const storage = this.storage;
    this.store = new NotificationStore(
      storage === undefined ? undefined : { open: (spec) => storage.open(spec) },
      (message) => this.logger?.warn(message),
    );
    // 启动先对一次账：上次进程留下的待批审批条目（挂起随进程消失）标过期，缺工作区的补解析。
    void this.reconcile().catch((error: unknown) => {
      this.logger?.warn(`notifications: 启动对账失败：${messageOf(error)}`);
    });
  }

  override async record(
    sessionId: SessionId,
    id: ToolCallId,
    questions: readonly NotificationQuestion[],
  ): Promise<QuestionNotification> {
    const record: QuestionNotification = {
      kind: "question",
      id: NotificationId(String(id)),
      sessionId,
      ...this.workspaceFieldsOf(sessionId),
      state: "pending",
      createdAt: Date.now(),
      read: false,
      questions,
    };
    await this.storeOf().put(record);
    return record;
  }

  override async recordApproval(
    sessionId: SessionId,
    asked: ApprovalAsked,
  ): Promise<ApprovalNotification> {
    const id = approvalNotificationIdOf(asked.approvalId);
    const existing = await this.findRecord(id);
    if (existing !== undefined && existing.kind === "approval") return existing;
    const record: ApprovalNotification = {
      kind: "approval",
      id,
      sessionId,
      ...this.workspaceFieldsOf(sessionId),
      state: "pending",
      createdAt: Date.now(),
      read: false,
      toolName: asked.toolName,
      ...(asked.callId === undefined ? {} : { callId: asked.callId }),
      ...(asked.reason === undefined ? {} : { reason: asked.reason }),
      target: {
        agentId: sessionId,
        event: APPROVAL_REQUEST_EVENT,
        ...(asked.callId === undefined ? {} : { callId: asked.callId }),
      },
    };
    await this.storeOf().put(record);
    return record;
  }

  override async list(): Promise<readonly NotificationRecord[]> {
    await this.reconcile();
    const records = await this.storeOf().entries();
    return [...records].sort((left, right) => right.createdAt - left.createdAt);
  }

  override async answer(
    id: NotificationId,
    answers: readonly NotificationAnswerItem[],
  ): Promise<QuestionNotification> {
    const record = await this.requireQuestion(id);
    if (record.state === "answered") {
      throw new Error(`notifications: 通知 ${id} 已经答过了`);
    }
    if (record.state === "skipped" || record.state === "closed") {
      throw new Error(`notifications: 通知 ${id} 不再接受回答（${record.state}）`);
    }
    const callId = ToolCallId(String(record.id));
    const agent = this.agents.get(record.sessionId);
    if (agent === undefined) {
      const queued: QuestionNotification = { ...record, pendingAnswer: answers };
      await this.storeOf().put(queued);
      return queued;
    }
    if (!this.deliver(agent, callId, answers)) {
      throw new Error(`notifications: 通知 ${id} 不在可答列表（原会话的提问状态已变）`);
    }
    const done: QuestionNotification = {
      ...record,
      state: "answered",
      read: true,
      answers,
    };
    await this.storeOf().put(done);
    return done;
  }

  override async ignore(id: NotificationId): Promise<QuestionNotification> {
    const record = await this.requireQuestion(id);
    if (record.state === "answered" || record.state === "skipped" || record.state === "closed") {
      return record;
    }
    const next: QuestionNotification = { ...record, state: "ignored", read: true };
    await this.storeOf().put(next);
    return next;
  }

  override async close(id: NotificationId): Promise<QuestionNotification> {
    const record = await this.requireQuestion(id);
    if (record.state !== "pending" && record.state !== "ignored") return record;
    this.settle(record);
    const next: QuestionNotification = { ...record, state: "closed", read: true };
    await this.storeOf().put(next);
    return next;
  }

  override async markRead(id: NotificationId): Promise<NotificationRecord> {
    const record = await this.requireRecord(id);
    if (record.read) return record;
    const next: NotificationRecord = { ...record, read: true };
    await this.storeOf().put(next);
    return next;
  }

  override async skipSession(sessionId: SessionId): Promise<void> {
    for (const record of await this.storeOf().entries()) {
      if (record.kind !== "question") continue;
      if (record.sessionId !== sessionId || record.state !== "pending") continue;
      this.settle(record);
      await this.storeOf().put({ ...record, state: "skipped", read: true });
    }
  }

  override async redeliver(sessionId: SessionId): Promise<void> {
    const agent = this.agents.get(sessionId);
    if (agent === undefined) return;
    for (const record of await this.storeOf().entries()) {
      if (record.kind !== "question") continue;
      if (record.sessionId !== sessionId || record.pendingAnswer === undefined) continue;
      const answers = record.pendingAnswer;
      let delivered = false;
      try {
        delivered = this.deliver(agent, ToolCallId(String(record.id)), answers);
      } catch (error: unknown) {
        this.logger?.warn(
          `notifications: 通知 ${record.id} 的离线答案补投失败：${messageOf(error)}`,
        );
      }
      if (!delivered) continue;
      const done: QuestionNotification = {
        kind: "question",
        id: record.id,
        sessionId: record.sessionId,
        ...(record.workspaceId === undefined ? {} : { workspaceId: record.workspaceId }),
        ...(record.workspaceTitle === undefined ? {} : { workspaceTitle: record.workspaceTitle }),
        questions: record.questions,
        state: "answered",
        createdAt: record.createdAt,
        read: true,
        answers,
      };
      await this.storeOf().put(done);
    }
  }

  override async decide(
    id: NotificationId,
    decision: ApprovalDecision,
  ): Promise<ApprovalNotification> {
    const record = await this.requireApproval(id);
    if (record.state !== "pending") {
      throw new Error(`notifications: 审批 ${id} 已不在挂起（${record.state}）`);
    }
    const gateway = this.gateway;
    if (gateway === undefined) throw new Error("notifications: 没有网关，审批决定无处结算");
    const handle = await this.handleOf(record);
    if (handle === undefined) {
      // 挂起已经不在（被会话卡应答、被取消、或上一进程留下的条目）：标过期再报错，不留残影。
      await this.storeOf().put({ ...record, state: "expired", read: true });
      throw new Error(`notifications: 审批 ${id} 已不在挂起（可能已被应答或取消）`);
    }
    handle.settle(decision);
    const next: ApprovalNotification = {
      ...record,
      state: decision === "allowed-once" ? "approved" : "rejected",
      decision,
      read: true,
    };
    await this.storeOf().put(next);
    return next;
  }

  override async settleApproval(
    sessionId: SessionId,
    approvalId: string,
    outcome: ApprovalOutcome,
  ): Promise<void> {
    const record = await this.findRecord(approvalNotificationIdOf(approvalId));
    if (record === undefined || record.kind !== "approval" || record.sessionId !== sessionId)
      return;
    const transition = outcomeTransition(record, outcome);
    if (transition === undefined) return;
    await this.storeOf().put({ ...record, ...transition, read: true });
  }

  override async reconcile(): Promise<void> {
    const entries = await this.storeOf().entries();
    const pendingApprovals = entries.filter(isPendingApproval);
    const pairs = await this.pairHandles(pendingApprovals);
    for (const record of entries) {
      let next: NotificationRecord = record;
      // 挂起已不在的待批条目标过期（网关挂起表是权威：进程重启后它为空，旧待批条目全部过期）。
      if (isPendingApproval(record) && !pairs.has(record.id)) {
        next = { ...record, state: "expired", read: true };
      }
      if (next.workspaceId === undefined) {
        const fields = this.workspaceFieldsOf(next.sessionId);
        if (fields.workspaceId !== undefined) next = { ...next, ...fields };
      }
      if (next !== record) await this.storeOf().put(next);
    }
  }

  onDispose(): void {
    void this.store?.close();
  }

  private storeOf(): NotificationStore {
    if (this.store === undefined) throw new Error("notifications: 服务还没 onInit");
    return this.store;
  }

  private async findRecord(id: NotificationId): Promise<NotificationRecord | undefined> {
    return (await this.storeOf().entries()).find((item) => item.id === id);
  }

  private async requireRecord(id: NotificationId): Promise<NotificationRecord> {
    const record = await this.findRecord(id);
    if (record === undefined) throw new Error(`notifications: 没有通知 ${id}`);
    return record;
  }

  private async requireQuestion(id: NotificationId): Promise<QuestionNotification> {
    const record = await this.requireRecord(id);
    if (record.kind !== "question") {
      throw new Error(`notifications: 通知 ${id} 不是提问（${record.kind}）`);
    }
    return record;
  }

  private async requireApproval(id: NotificationId): Promise<ApprovalNotification> {
    const record = await this.requireRecord(id);
    if (record.kind !== "approval") {
      throw new Error(`notifications: 通知 ${id} 不是审批（${record.kind}）`);
    }
    return record;
  }

  // 一条待批审批条目对应的挂起句柄（把所有待批条目一起配对，缺 callId 的按时间序逐位对上）。
  private async handleOf(record: ApprovalNotification): Promise<PendingApprovalHandle | undefined> {
    const pending = (await this.storeOf().entries()).filter(isPendingApproval);
    const pairs = await this.pairHandles(pending);
    return pairs.get(record.id);
  }

  private async pairHandles(
    entries: readonly ApprovalNotification[],
  ): Promise<ReadonlyMap<NotificationId, PendingApprovalHandle>> {
    if (entries.length === 0 || this.gateway === undefined) return new Map();
    const handles = await pendingApprovalHandles(this.gateway, this.sessions, (message) =>
      this.logger?.warn(message),
    );
    return pairApprovalHandles(entries, handles);
  }

  private workspaceFieldsOf(sessionId: SessionId): WorkspaceFields {
    const registry = this.workspaces;
    if (registry === undefined) return {};
    try {
      const workspace = registry.resolveBySession(sessionId);
      return workspace === undefined
        ? {}
        : { workspaceId: workspace.id, workspaceTitle: workspace.title };
    } catch (error: unknown) {
      this.logger?.warn(`notifications: 解析会话 ${sessionId} 的工作区失败：${messageOf(error)}`);
      return {};
    }
  }

  /** 把答案投进原会话（上游 `userQuestions.answer`：写成用户消息并 steer）。 */
  private deliver(
    agent: Agent,
    callId: ToolCallId,
    answers: readonly NotificationAnswerItem[],
  ): boolean {
    const batch: Parameters<UserQuestions["answer"]>[2] = {
      answers: answers.map((item) => ({
        id: item.id,
        selected: [...item.selected],
        ...(item.custom === undefined ? {} : { custom: item.custom }),
      })),
    };
    return this.questions.answer(agent, callId, batch);
  }

  /** 用全空答案 settle 投影（= 用户跳过）；离线时不做（原会话再起来由跳过的新输入路径处理）。 */
  private settle(record: QuestionNotification): void {
    const agent = this.agents.get(record.sessionId);
    if (agent === undefined) return;
    const empty = record.questions.map((question) => ({ id: question.id, selected: [] }));
    try {
      if (!this.deliver(agent, ToolCallId(String(record.id)), empty)) {
        this.logger?.warn(
          `notifications: 通知 ${record.id} 的跳过没能 settle（原会话的提问状态已变）`,
        );
      }
    } catch (error: unknown) {
      this.logger?.warn(`notifications: 通知 ${record.id} 的跳过没能 settle：${messageOf(error)}`);
    }
  }
}
