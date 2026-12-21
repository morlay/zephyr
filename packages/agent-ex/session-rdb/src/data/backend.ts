import type { SessionId } from "@morlay/dsh-session/contract";
import type { Database } from "@morlay/zephyr-rdb";
import type { StorageRepository } from "@morlay/session-rdb/contract";
import type { UsageAggregate } from "./usage.ts";

// 行 / 读面 / 写事务 / 列引用 / 行过滤条件都是**上下层共用的形状**，家在 `contract/`（最底层）：
// `contract/session-rdb-store.contract.ts` 与 `contract/branch-port.contract.ts` 也要引用它们，
// 而 data 是 contract 的下层。这里只做转出，不再另立一份。
export type {
  BackendTx,
  SegmentRow,
  EventFilterColumns,
  EventInsert,
  EventRow,
  ReadModel,
  SessionFilterColumns,
  SessionRow,
  SessionRowsArchivedFilter,
  SessionRowsFilterArgs,
  SessionRowsOriginFilter,
} from "@morlay/session-rdb/contract";
import type { BackendTx, ReadModel } from "@morlay/session-rdb/contract";

// 「会话行」列表项：管理面自己的列表（完整语料含归档 + 标题 + 最后活动时间）；为何与官方 `session/list`
// 分开见 ADR-会话列表两条路。
export interface SessionListRowRecord {
  sessionId: string;
  title: string | null;
  origin: string | null;
  cwd: string | null;
  createdAt: number;
  // 该会话最后一个事件的时间（没有事件时回落 `createdAt`）。
  updatedAt: number;
  archived: boolean;
  subagent: boolean;
  // 所属工作区标题；不属于任何工作区时为 null。
  workspace: string | null;
}

// 会话行列表的查询条件：搜索、子代理过滤与分页都在后端做（前端分页等于每次拉全量）。
export interface SessionListRowsQuery {
  // 匹配标题或所属工作区标题（大小写不敏感）；空串即不过滤。
  query?: string;
  // 是否连子代理派生会话一起返回（默认不含）。
  includeSubagents?: boolean;
  limit?: number;
  offset?: number;
}

export interface SessionListRowsPage {
  items: SessionListRowRecord[];
  // 过滤后的总数（分页前的），前端据此算页数。
  total: number;
}

// 可回收空间：空闲页数与「这些页折成多少字节」（阈值判据用，不额外建表）。
export interface DatabaseReclaimable {
  readonly pageCount: number;
  readonly pageSize: number;
  readonly freelistCount: number;
  /** 空闲页 × 页大小（字节）：VACUUM 之后大概能还回去这么多。 */
  readonly reclaimableBytes: number;
}

export interface Backend {
  readonly kind: "sqlite" | "postgres";

  /** 执行面：一致性检查这类只读扫表需要它（不做方言判断，只用 rdbkit 的原语）。 */
  readonly database: Database;

  readonly storeIdentity: string;

  readonly storage: StorageRepository;

  /** 读面：会话行与事件行的查询（不再是 Backend 自己的 6 个转发方法）。 */
  readonly reads: ReadModel;

  open(): Promise<void>;

  transaction<T>(fn: (tx: BackendTx) => Promise<T>): Promise<T>;

  // 删除已无桥接行引用的事件行（孤儿），返回删除行数。
  collectOrphans(): Promise<number>;

  // 父会话已不存在的 subagent 会话（含级联）：父被删后它们成了孤儿。
  // `f_parent_session` 为 NULL 的**不算**孤儿（不知道父是谁 ≠ 父不存在），只计数（`skippedUnknownParent`）。
  listOrphanSubagentSessions(): Promise<{
    readonly ids: readonly SessionId[];
    readonly skippedUnknownParent: number;
  }>;

  // 用量统计的原始聚合：读三张派生统计表（`t_event_usage` + 两张会话汇总表），给出总量 / subagent 拆分、
  // 按天×模型的桶与按会话的行（事件行去重、排除孤儿）；`sinceMs` 起算（省略即全量），起点须对齐本地零点。
  usageReport(sinceMs?: number): Promise<UsageAggregate>;

  // 按会话重算两张汇总表（`t_session_usage` / `t_session_counts`）：**这两张表的唯一写入口**。
  // 口径 = 本会话视图（含继承前缀），与读路径同一份段条件；append / fork / 整段重写之后都调它。
  // 见 `.agents/designs/20261209-会话日志、派生与继承.md` 的「设计与边界」3（派生数据）。
  rebuildSessionStats(id: SessionId): Promise<void>;

  // 三张派生统计表清空后全量重算（整理数据的一步）；返回涉及的会话数。
  // `options.sessions: false` 时只回填 `t_event_usage`（两张会话汇总表由调用方按会话分批重算）。
  rebuildAllStats(options?: {
    readonly batchSize?: number;
    readonly onBatch?: (batch: {
      phase: string;
      rows: number;
      cursor: string | undefined;
    }) => Promise<void>;
    readonly sessions?: boolean;
  }): Promise<number>;

  // 重算这些用量行的引用标记（`f_referenced` / `f_subagent`）：会话删除 / 日志重写之后调用，
  // `eventIds` 是被删掉的那批桥接行引用的事件（只有它们的引用可能消失）。
  // fork 与撤回（rewind）都**不**走这里——它们不改变已发生过的消耗（会话级汇总按「含继承前缀」重算，见
  // `.agents/designs/20261209-会话日志、派生与继承.md` 的「设计与边界」3 与「行为与边界」11）。
  refreshEventUsageFlags(eventIds: readonly string[]): Promise<void>;

  // 删掉一个会话的汇总行（会话删除时显式清；库里没有外键，没有任何级联可依赖）。
  deleteSessionStats(id: SessionId): Promise<void>;

  // 回收空间与统计（含 VACUUM）；不得在事务内执行。
  vacuum(): Promise<void>;

  // VACUUM 之前把 WAL 收干净（SQLite `wal_checkpoint(TRUNCATE)`；PostgreSQL 没有这一层，空操作）。
  // 带着几百 MB 的 WAL 进 VACUUM 会让它慢到像卡死（真机观察）。
  checkpointWal(): Promise<void>;

  // 库的空闲空间：VACUUM 值不值得跑由它决定（SQLite 读 `freelist_count` / `page_count` / `page_size`）。
  // PostgreSQL 没有等价口径（autovacuum 自己管），返回 undefined。
  reclaimable(): Promise<DatabaseReclaimable | undefined>;

  close(): Promise<void>;
}
