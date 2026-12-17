// RDB 后端的**能力面**：`sessionPersistence` 契约之外的那几件（管理面动作、行级读）。
//
// 为什么不是一个独立令牌：一个实例只能占一个令牌，而 `sessionPersistence` 那个令牌已被上游契约固定。
// 所以这一面在契约上声明成普通接口，由 `sessionPersistence` 的实现提供，消费方在边界处探测一次。
import type { SessionEvent, SessionHeader } from "@morlay/dsh-session/contract";
import type { Condition } from "@morlay/zephyr-rdb";
import { z } from "zod";
import type { BatchItemResult } from "./batch-result.contract.ts";
import type { EventRow, ReadModel, SessionRow } from "./data-shapes.contract.ts";
import type { EventFilterColumns, SessionFilterColumns } from "./data-shapes.contract.ts";
import type {
  SessionLocateRequest,
  SessionLocateValue,
  SessionRepairAction,
  SessionRepairValue,
  SessionRowsItem,
  SessionRowsSearchStage,
} from "./session-admin.contract.ts";
import type { ConsistencyReport } from "./consistency.contract.ts";
import type { SessionUsageValue } from "./session-usage.contract.ts";
import type { SessionRowsFilterArgs } from "./data-shapes.contract.ts";

import type { SessionLibraryStatusValue, SessionVacuumResult } from "./session-admin.contract.ts";

// rewind（就地截断 / 恢复）的结果：端点（`POST /sessions/{sessionId}/rewind`）与写口共用同一份。
export interface RewindOutcome {
  /** 保留的事件条数，**配平之后**的实际值（悬空的 `step/start` 会被一并丢掉）。 */
  readonly keptLength: number;
  readonly softDeletedEvents: number;
  /** 连带修剪的会话（含递归到的孙）。 */
  readonly softDeletedSessions: readonly string[];
  /**
   * 保留段里最后一个 `turn/start` 的 turn（没有活会话时省略）。
   *
   * 谁需要它：**活 agent 的 turn 游标**。rewind 之后必须把游标复位到这一格，重放那一轮才会复用被截掉
   * 那一轮的号；不复位就是 turn 跳号——上游按 turn 折叠的投影找不到那一轮，界面上是「发出去了但一直排队」。
   */
  readonly lastTurn?: number;
  /**
   * 这次截断之后写回保留前缀的事件条数（重放范围 + 闭合）。
   *
   * 谁需要它：**客户端**。它要知道「被撤的那一轮里还有东西留下来了」，否则界面上看到的仍是原来那段。
   */
  readonly suffixLength?: number;
}

/** `RewindOutcome` 的 schema（rewind 的 200 响应里那几格）。 */
export const RewindOutcomeSchema = z.object({
  keptLength: z.number(),
  softDeletedEvents: z.number(),
  softDeletedSessions: z.array(z.string()).readonly(),
  lastTurn: z.number().optional(),
  suffixLength: z.number().optional(),
});

/**
 * 一条要写回保留前缀之后的**重放范围事件**：带上原事件的内容，不带 `seq` / `time`。
 *
 * 为什么不带 `seq`：写回的起点是截断之后的保留长度（`keptLength`），只有写口知道它——
 * 让调用方先算一遍 seq 就等于把「从保留长度起连续」这条不变量复制到第二处。
 *
 * 形状的**语义 owner** 是 `endpoint/cut.ts` 的 `SeedEvent`（切点算出来的后缀就是它）；
 * 这里放一份是因为写口（数据面）要用同一个形状，而 `contract` 不能引 `endpoint`（面矩阵）——
 * 与 {@link RewindOutcome} 同一条口径：端点与写口共用的形状住在契约面，端点面只转出。
 */
export interface ReplayRangeEvent {
  readonly type: string;
  readonly data: unknown;
  /**
   * 原事件的可忽略信封（实验插件的 `plugin:*` 记录用）：未知事件类型没有它，上游持久化校验
   * （`validateStoredEvents`）会拒绝写入整条日志。写回时必须原样带走。
   */
  readonly ignorable?: true;
  readonly surfaceOp?: unknown;
  readonly sourceEventSeqs?: readonly number[];
}

// 整理数据的计数。
export interface SessionOrganizeReport {
  readonly orphanSessions: number;
  // 孤儿候选总数（`orphanSessions` 的分母）。
  readonly orphanSessionCandidates?: number;
  // 其中「因父已删」删掉的 subagent 会话数（含级联）；老版本没有这两格。
  readonly orphanSubagentSessions?: number;
  // `f_parent_session` 为 NULL（不知道父是谁）而**跳过**的 subagent 会话数。
  readonly skippedUnknownParent?: number;
  readonly orphanEvents: number;
  // 删掉的附件对象数（对象 + alias）。可选：回填完成前这一步是空操作，老版本也没有这一项。
  readonly orphanAttachments?: number;
  readonly rebuiltSessions: number;
  // 物化了几条继承 / 收掉了几行桥接（整理里「物化 → 收桥接行」两步的结果）。
  readonly materializedSessions?: number;
  readonly prunedBridgeRows?: number;
  // 还在等「会话行消失」的软删行数（整理不收它们：可恢复优先）。
  readonly softDeletedPending?: number;
  // 各步毫秒（`migrations` / `materialize` / `prune` / `orphans` / `stats` / `checkpoint` / `vacuum`）。
  readonly durations?: Readonly<Record<string, number>>;
}

// 整理的可选项：`vacuum: false` 跳过最后那步（先看回收与统计结果时用）；`onStage` 是进度出口。
export interface SessionOrganizeOptions {
  readonly vacuum?: boolean;
  // 这一轮的身份（写进回执 `t_organize_runs`）。
  readonly jobId?: string;
  // 阶段内进度（每批一次）。
  readonly onProgress?: (progress: { readonly done: number; readonly total: number }) => void;
  readonly onStage?: (
    stage:
      | "migrations"
      | "sessions"
      | "materialize"
      | "prune"
      | "events"
      | "attachments"
      | "stats"
      | "checkpoint"
      | "vacuum",
  ) => void;
}

// 一次用量聚合的结果——与 wire 面报的是**同一份**数值形状（`SessionUsageValue`），不再各写一份。
export type SessionUsageAggregate = SessionUsageValue;

// 会话行列表的查询条件：搜索、结构化过滤与分页（与端点请求一一对应）。
export interface SessionRowsQuery extends SessionRowsFilterArgs {
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
}

// 行级查询的一页：实际走的搜索段一并交回（页面据此标注两段式）。
export interface SessionRowsPage {
  readonly items: SessionRowsItem[];
  readonly total: number;
  readonly searchStage?: SessionRowsSearchStage;
}

// 批量删除的一条结果：失败的项带域码，成功的项不带。三条批量动作共用 `BatchItemResult`。
export type SessionBulkDeleteItem = BatchItemResult;

// 批量删除的整批结果：逐条结算，不因一条失败回滚整批。
export interface SessionBulkDeleteResult {
  readonly items: readonly SessionBulkDeleteItem[];
}

// 批量导出的一条：成功给上游 format 的日志文件名与 JSONL 正文，失败带域码（不存在的会话给 SESSION_NOT_FOUND）。
export interface SessionExportItem extends BatchItemResult {
  // 上游 session format 的 artifact 名（`session.vN.jsonl`）：一份 zip 里就放它，不另立 manifest。
  readonly filename?: string | undefined;
  // 整段日志的 JSONL 正文（上游 format：header 行 + 事件行）。
  readonly content?: string | undefined;
}

// 批量导出的整批结果：逐条，一条失败不影响其它条。
export interface SessionExportBatchResult {
  readonly items: readonly SessionExportItem[];
}

// 批量导入的一条：成功给新铸的会话 id 与包里的 artifact 名，失败带域码。
export interface SessionImportBatchItem extends Omit<BatchItemResult, "sessionId"> {
  // 失败条**没有建成**，所以没有会话 id（不是空串）。
  readonly sessionId?: string | undefined;
  // zip 里那份 artifact 的文件名（`parseSessionFormatLogFilename` 认出来的）；认不出来时缺省。
  readonly filename?: string | undefined;
}

// 批量导入的整批结果：逐条，一条坏包不影响其它包。
export interface SessionImportBatchResult {
  readonly items: readonly SessionImportBatchItem[];
}

// 事件定位的条件：与端点请求一一对应（会话身份由调用参数给）。
export type SessionEventLocatorQuery = Omit<SessionLocateRequest, "sessionId">;

export interface SessionRdbStore {
  // 后端就绪（live 路由先等它）。
  readonly ready: Promise<void>;

  // 一致性检查：派生统计表与事件行对不对得上（只读、只报告；修不修由调用方决定）。
  checkConsistency(): Promise<ConsistencyReport>;

  // 读面：会话行 / 事件行的条件查询（筛选下推到 SQL 用的就是它）。
  readModel(): ReadModel;

  // 会话行 → header 与继承前缀长度：**不读日志**（`load` 会把整段事件拉回来）。
  headerOf(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ header: SessionHeader; inheritedEventCount: number } | undefined>;

  // 筛选下推：列引用 + 条件查询。调用方拿列拼条件，条件进 WHERE。
  sessionFilterColumns(): SessionFilterColumns;

  eventFilterColumns(): EventFilterColumns;

  selectSessionRows(condition?: Condition): Promise<SessionRow[]>;

  selectEventRows(id: string, condition?: Condition): Promise<EventRow[]>;

  // 读整段日志（含格式转换与读视图修复）。
  readRawEvents(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ meta: SessionHeader; events: readonly SessionEvent[] }>;

  // 一次完整读（含继承前缀的账目）：`load` 的语义是「读一次完整快照」，不经 handle 面再读一遍。
  load(
    id: string,
    signal?: AbortSignal,
  ): Promise<{
    meta: SessionHeader;
    inheritedEventCount: number;
    events: readonly SessionEvent[];
  }>;

  // 从某个 seq 起读（分支与管理面只用尾部窗口）。
  readFrom(
    id: string,
    fromSeq: number,
    signal?: AbortSignal,
  ): Promise<{
    meta: SessionHeader;
    inheritedEventCount: number;
    events: readonly SessionEvent[];
  }>;

  // 一次 append（开写句柄、追加、关句柄）。
  append(id: string, events: readonly SessionEvent[]): Promise<void>;

  // 建会话并追加一批（导入通道用）。
  createAndAppend(
    header: SessionHeader,
    events: readonly SessionEvent[],
    inheritedEventCount?: number,
  ): Promise<void>;

  // 整段日志的导出件（文件名 + JSONL 文本）。
  readRaw(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ inheritedEventCount: number; filename: string; content: string } | undefined>;

  // 管理面的会话行列表：完整语料（含归档）+ 标题 + 最后活动时间。
  listRows(query?: SessionRowsQuery): Promise<SessionRowsPage>;

  // 只允许删除已归档且不在运行中的会话。
  deleteSession(id: string, signal?: AbortSignal): Promise<void>;

  // 就地截断（rewind）：软删 `[atSeq, head]` 的桥接行，`restore: true` 时把最近一批还回来。
  // `atSeq` **不含**切点（与 fork 的 `atSeq` 相反）；返回配平之后的保留条数。
  rewindSession(
    id: string,
    atSeq: number,
    options?: { readonly restore?: boolean },
  ): Promise<RewindOutcome>;

  // 把「重放范围 + 闭合」写回保留前缀之后：`seq` 从 `keptLength` 起连续编号，`time` 取写回时刻。
  // 活会话进内存 log（写句柄由 live 路由跟着走），冷会话直接落库——同一个口的两种形态由它收口。
  appendSuffix(
    id: string,
    keptLength: number,
    events: readonly ReplayRangeEvent[],
  ): Promise<number>;

  // 事件定位：条件（文本 LIKE / 类型 / 角色 / 名字 / 时间 / seq 窗口）下推到 SQL，只回命中片段与窗口。
  locateEvents(sessionId: string, query?: SessionEventLocatorQuery): Promise<SessionLocateValue>;

  // 坏会话的三个修法：逐会话、不动别的会话；修法语义见各实现。
  repairSession(sessionId: string, action: SessionRepairAction): Promise<SessionRepairValue>;

  // 批量删除：逐条复用单条的守卫，返回逐条结果；整批不回滚。
  bulkDelete(ids: readonly string[]): Promise<SessionBulkDeleteResult>;

  // 整段导入（zip 里的 JSONL 或已有会话的整体替换）；`signal` 是取消信号，取消即「目标原样」。
  importZip(zip: Uint8Array, targetId?: string, signal?: AbortSignal): Promise<string>;

  // 批量导出：逐条复用单条导出（同一份上游 format），逐条结算。
  exportMany(ids: readonly string[]): Promise<SessionExportBatchResult>;

  // 批量导入：逐条把 zip 落成新会话，逐条结算（坏包不影响其它包）；`signal` 在逐条之间查。
  importMany(zips: readonly Uint8Array[], signal?: AbortSignal): Promise<SessionImportBatchResult>;

  // 回收孤儿会话与事件行，重算派生统计，再 VACUUM；`signal` 的取消点全在破坏性动作之前。
  organize(signal?: AbortSignal, options?: SessionOrganizeOptions): Promise<SessionOrganizeReport>;

  // 库层面的状态：待迁移条数 / 未建索引的会话数 / 可回收空间与「值不值得压缩」。
  libraryStatus(): Promise<SessionLibraryStatusValue>;

  // 压缩数据库（独立动作，不进整理）：`checkpoint → vacuum → checkpoint`，返回回收量。
  vacuumDatabase(options?: {
    readonly onStage?: (stage: "checkpoint" | "vacuum") => void;
  }): Promise<SessionVacuumResult>;

  // 用量统计的一次聚合。
  usageReport(sinceMs?: number): Promise<SessionUsageAggregate>;

  // 已归档的会话 id 集。
  archivedSessionIds(): Promise<ReadonlySet<string>>;

  // storage 接管要的库句柄：与后台是**同一个库**（KV 域与会话表同库，事务才能跨着用）。
  // 后端打开之后才有值，所以是异步口。
  storageRepository(): Promise<import("./storage-repository.contract.ts").StorageRepository>;

  // 卸载时关掉后端。
  close(): Promise<void>;

  // live 会话内存 log 的失效钩子（整段替换日志之后复用）。
  resetLiveDerivedState(session: unknown): void;
}

// 能力探测：`sessionPersistence` 的实现不是 RDB 后端时给出**指名**的失败，而不是让调用方读到 `undefined`。
export function asRdbStore(persistence: unknown): SessionRdbStore {
  if (!hasReadModel(persistence)) {
    throw new Error(
      "本装配的 sessionPersistence 不是 RDB 后端：管理面与行级读需要 @morlay/session-rdb 的存储实现",
    );
  }
  return persistence;
}

// RDB 后端唯一必需的辨识点：读模型（管理面与行级读都从它取）。用 `in` 收窄，不声明一个形状再断言。
function hasReadModel(value: unknown): value is SessionRdbStore {
  if (typeof value !== "object" || value === null) return false;
  return "readModel" in value && typeof value.readModel === "function";
}
