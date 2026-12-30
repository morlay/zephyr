// 通知条目的持久化：`notifications` 域（表 `items`，键 = 通知条目身份）。
//
// 提问与审批条目落同一张表：域 `version` 升到 2 并声明 `compatibleVersions: [1]`——旧版本（没有 `kind` 的提问
// 记录）照读（读面补成 `kind: "question"`）、新写盖 2、未改动的旧记录保持原版本，不写迁移脚本。
// 域层不判记录（与 `session-mode` 同一个理由）：读面逐条校验，形状不对的记录按「没有这条」处理并 warn，
// 一条坏记录不会让整次打开失败。装配没有存储域时退回内存（headless 最小装配照常能跑）。
import { StorageDomainPlugin } from "@morlay/dsh-storage";
import { z } from "zod";
import { ToolCallId } from "@morlay/dsh-agent/contract";
import { SessionId } from "@morlay/dsh-session/contract";
import { WorkspaceId } from "@morlay/dsh-workspace/contract";
import {
  NotificationId,
  type ApprovalDecision,
  type ApprovalNotification,
  type ApprovalNotificationState,
  type NotificationAnswerItem,
  type NotificationQuestion,
  type NotificationRecord,
  type PendingApprovalTarget,
  type QuestionNotification,
  type QuestionNotificationState,
} from "@morlay/notifications/contract";

/** 域的名字：存储介质的 unit 名。 */
export const NOTIFICATIONS_DOMAIN = "notifications";

/** 表名：一条记录 = 一条通知条目（提问问题批或挂起审批）。 */
export const NOTIFICATIONS_TABLE = "items";

// 域层只当搬运工：记录判据在读面（`parseRecord`）。
const anyRecord: StorageDomainPlugin.DomainTableSpec<NotificationId>["valueSchema"] = z.unknown();

/**
 * `notifications` 的域声明：一个 `items` 表，键是通知条目身份。
 *
 * `version: 2` + `compatibleVersions: [1]`：v1 的记录是「没有 `kind` 的提问记录」，当前读面也接受它们
 * （`kind` 缺省按提问解）；写新记录盖 2，没改动的旧记录保留 1。
 */
export const notificationsDomainSpec = StorageDomainPlugin.defineDomain({
  name: NOTIFICATIONS_DOMAIN,
  version: 2,
  compatibleVersions: [1],
  tables: { items: StorageDomainPlugin.domainTable<NotificationId, unknown>(anyRecord) },
});

/** 打开后的域句柄。 */
export type NotificationsDomain = StorageDomainPlugin.Domain<typeof notificationsDomainSpec>;

/** 打开域的能力：真实现是 `StorageDomain`，测试里可以给一个只实现 `open` 的替身。 */
export interface NotificationsDomainOpener {
  open(spec: typeof notificationsDomainSpec): Promise<NotificationsDomain>;
}

const QUESTION_STATES: ReadonlySet<string> = new Set([
  "pending",
  "answered",
  "skipped",
  "ignored",
  "closed",
]);

const APPROVAL_STATES: ReadonlySet<string> = new Set([
  "pending",
  "approved",
  "rejected",
  "expired",
]);

const DECISIONS: ReadonlySet<string> = new Set(["allowed-once", "rejected"]);

function isQuestionState(value: unknown): value is QuestionNotificationState {
  return typeof value === "string" && QUESTION_STATES.has(value);
}

function isApprovalState(value: unknown): value is ApprovalNotificationState {
  return typeof value === "string" && APPROVAL_STATES.has(value);
}

function isDecision(value: unknown): value is ApprovalDecision {
  return typeof value === "string" && DECISIONS.has(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseQuestion(value: unknown): NotificationQuestion | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value.id !== "string" || typeof value.question !== "string") return undefined;
  const question: NotificationQuestion = {
    id: value.id,
    question: value.question,
    ...(typeof value.header === "string" ? { header: value.header } : {}),
    ...(Array.isArray(value.options) ? { options: parseOptions(value.options) } : {}),
    ...(typeof value.multiSelect === "boolean" ? { multiSelect: value.multiSelect } : {}),
  };
  return question;
}

function parseOptions(
  value: readonly unknown[],
): readonly { readonly label: string; readonly description?: string }[] {
  const options: { readonly label: string; readonly description?: string }[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.label !== "string") continue;
    options.push({
      label: item.label,
      ...(typeof item.description === "string" ? { description: item.description } : {}),
    });
  }
  return options;
}

function parseAnswerItem(value: unknown): NotificationAnswerItem | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || !Array.isArray(value.selected))
    return undefined;
  const selected: string[] = [];
  for (const item of value.selected) {
    if (typeof item !== "string") return undefined;
    selected.push(item);
  }
  return {
    id: value.id,
    selected,
    ...(typeof value.custom === "string" ? { custom: value.custom } : {}),
  };
}

function parseAnswers(value: unknown): readonly NotificationAnswerItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const answers: NotificationAnswerItem[] = [];
  for (const item of value) {
    const answer = parseAnswerItem(item);
    if (answer === undefined) return undefined;
    answers.push(answer);
  }
  return answers;
}

/** 一条记录里两种 kind 都有的字段（解析后逐项判，缺一个整条作废）。 */
interface CommonFields {
  readonly sessionId: SessionId;
  readonly createdAt: number;
  readonly read: boolean;
  readonly workspaceId?: WorkspaceId;
  readonly workspaceTitle?: string;
}

function parseCommonFields(stored: Record<string, unknown>): CommonFields | undefined {
  if (typeof stored.sessionId !== "string") return undefined;
  if (typeof stored.createdAt !== "number" || typeof stored.read !== "boolean") return undefined;
  return {
    sessionId: SessionId(stored.sessionId),
    createdAt: stored.createdAt,
    read: stored.read,
    ...(typeof stored.workspaceId === "string"
      ? { workspaceId: WorkspaceId(stored.workspaceId) }
      : {}),
    ...(typeof stored.workspaceTitle === "string" ? { workspaceTitle: stored.workspaceTitle } : {}),
  };
}

function parseQuestionRecord(
  stored: Record<string, unknown>,
  id: NotificationId,
  common: CommonFields,
): QuestionNotification | undefined {
  if (!isQuestionState(stored.state) || !Array.isArray(stored.questions)) return undefined;
  const questions: NotificationQuestion[] = [];
  for (const item of stored.questions) {
    const question = parseQuestion(item);
    if (question === undefined) return undefined;
    questions.push(question);
  }
  const answers = parseAnswers(stored.answers);
  const pendingAnswer = parseAnswers(stored.pendingAnswer);
  return {
    kind: "question",
    id,
    ...common,
    state: stored.state,
    questions,
    ...(answers === undefined ? {} : { answers }),
    ...(pendingAnswer === undefined ? {} : { pendingAnswer }),
  };
}

function parseTarget(value: unknown): PendingApprovalTarget | undefined {
  if (!isRecord(value) || typeof value.agentId !== "string" || typeof value.event !== "string")
    return undefined;
  return {
    agentId: SessionId(value.agentId),
    event: value.event,
    ...(typeof value.callId === "string" ? { callId: ToolCallId(value.callId) } : {}),
  };
}

function parseApprovalRecord(
  stored: Record<string, unknown>,
  id: NotificationId,
  common: CommonFields,
): ApprovalNotification | undefined {
  if (!isApprovalState(stored.state) || typeof stored.toolName !== "string") return undefined;
  const target = parseTarget(stored.target);
  if (target === undefined) return undefined;
  const decision = isDecision(stored.decision) ? stored.decision : undefined;
  return {
    kind: "approval",
    id,
    ...common,
    state: stored.state,
    toolName: stored.toolName,
    ...(typeof stored.callId === "string" ? { callId: ToolCallId(stored.callId) } : {}),
    ...(typeof stored.reason === "string" ? { reason: stored.reason } : {}),
    target,
    ...(decision === undefined ? {} : { decision }),
  };
}

/**
 * 把介质里的一条记录读成 {@link NotificationRecord}：整条都要合法，任何一个字段不对就整条作废。
 *
 * 旧记录（没有 `kind`）当 `kind: "question"`：v1 只有提问记录，它的键就是 `callId`（与条目身份同值）。
 * @param stored - 介质里的原始值。
 * @param id - 表中键（条目身份）。
 * @returns 记录；不合法时 `undefined`。
 */
export function parseRecord(stored: unknown, id: NotificationId): NotificationRecord | undefined {
  if (!isRecord(stored)) return undefined;
  const common = parseCommonFields(stored);
  if (common === undefined) return undefined;
  if (stored.kind === "approval") return parseApprovalRecord(stored, id, common);
  if (stored.kind === undefined || stored.kind === "question") {
    return parseQuestionRecord(stored, id, common);
  }
  return undefined;
}

/** 通知条目的存储：有存储域就落盘，没有就只在内存。 */
export class NotificationStore {
  private opened: Promise<NotificationsDomain> | undefined;

  private readonly memory = new Map<NotificationId, NotificationRecord>();

  /**
   * @param storage - 打开域的能力；`undefined` = 只用内存。
   * @param warn - 坏记录的一条告警（装配面接 `logger.warn`）。
   */
  constructor(
    private readonly storage: NotificationsDomainOpener | undefined,
    private readonly warn: (message: string) => void,
  ) {}

  /** 列出全部合法记录。 */
  async entries(): Promise<readonly NotificationRecord[]> {
    if (this.storage === undefined) return [...this.memory.values()];
    const records: NotificationRecord[] = [];
    for (const [key, stored] of (await this.table()).entries()) {
      const record = parseRecord(stored, key);
      if (record === undefined) {
        this.warn(`notifications: 通知 ${key} 的记录不合法，跳过`);
        continue;
      }
      records.push(record);
    }
    return records;
  }

  /** 写一条记录（整条替换）。 */
  async put(record: NotificationRecord): Promise<void> {
    if (this.storage === undefined) {
      this.memory.set(record.id, record);
      return;
    }
    await (await this.table()).put(record.id, record);
  }

  /** 关掉打开过的域句柄（行卸载时用）。没开过就什么都不做。 */
  async close(): Promise<void> {
    const opened = this.opened;
    this.opened = undefined;
    if (opened === undefined) return;
    const domain = await opened.catch(() => undefined);
    await domain?.close();
  }

  // 懒开，失败不留半个句柄：下一次读 / 写再试一次。
  private domain(): Promise<NotificationsDomain> {
    if (this.storage === undefined) throw new Error("notifications: 没有存储域");
    this.opened ??= this.storage.open(notificationsDomainSpec).catch((error: unknown) => {
      this.opened = undefined;
      throw error;
    });
    return this.opened;
  }

  private async table(): Promise<ReturnType<NotificationsDomain["table"]>> {
    return (await this.domain()).table(NOTIFICATIONS_TABLE);
  }
}
