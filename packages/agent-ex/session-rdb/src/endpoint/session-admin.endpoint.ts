// `sessionAdmin` 这一组的跨端契约：会话管理页（列表 / 删除 / 导入 / 导出 / 整理 / 用量）。
//
// 源包的五条 HTTP 路由（`/api/morlay/v1/session/{rows,delete,import,export,organize,usage}`）在这里
// 收成一组 remote 方法：路径定动作的那层由方法名承担，错误码走 `RemoteResultWire` 的 `error.code`。
// 从**契约面**取，不从 `/ui` 取：`/ui` 是浏览器半那个桶（它一路拖到上游 client UI 行与 CSS），
// 而 `RemoteGroup` / `RemoteMethod` / `remoteDescriptorsOf` / `RemoteResultWire` 都是**两端共用**的词汇，
// 它们的家在 `@morlay/zephyr-app/contract`（`/ui` 自己也是从那里转出的）。端点面属宿主半，引 `/ui` 就把
// 整条浏览器半拖进宿主进程。
import {
  RemoteGroup,
  RemoteMethod,
  remoteDescriptorsOf,
  type RemoteResultWire,
} from "@morlay/zephyr-app/contract";
import type { BatchItemResult } from "@morlay/session-rdb/contract";
import type { SessionUsageValue } from "@morlay/session-rdb/contract";
// 行形状、两段式搜索段与 locate / repair 的载荷：home 在契约面（`contract/session-admin.contract.ts`）。
// 契约面引端点面（`contract→endpoint`）在面矩阵里是红，端点面引契约面才是允许的那条边；`./endpoint`
// 出口仍转出这些名字，wire 面的消费方不用改 import。
import type {
  SessionLocateRequest,
  SessionLocateValue,
  SessionRepairRequest,
  SessionRepairValue,
  SessionRowsItem,
  SessionRowsSearchStage,
} from "@morlay/session-rdb/contract";
export type {
  SessionLocateItem,
  SessionLocateRequest,
  SessionLocateValue,
  SessionRepairAction,
  SessionRepairRequest,
  SessionRepairValue,
  SessionRowsItem,
  SessionRowsSearchStage,
} from "@morlay/session-rdb/contract";

export interface SessionRowsRequest {
  readonly query?: string;
  readonly includeSubagents?: boolean;
  // 结构化过滤：最近活动时间（与列表的 updatedAt 同列）、来源、归档状态。
  readonly updatedAfter?: number;
  readonly updatedBefore?: number;
  readonly origin?: "human" | "subagent";
  readonly archived?: "only" | "unarchived";
  readonly page?: number;
  readonly pageSize?: number;
}

export interface SessionRowsValue {
  readonly items: readonly SessionRowsItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  // 实际走的搜索段（prefix / contains / none）：前缀没命中才退全文。
  readonly searchStage?: SessionRowsSearchStage;
}

export interface SessionDeleteRequest {
  readonly sessionId: string;
}

export interface SessionDeleteValue {
  readonly deleted: string;
}

// 批量删除的请求与逐条结果：失败项带域码，整批不回滚。
export interface SessionBulkDeleteRequest {
  readonly sessionIds: readonly string[];
}

// 批量删除的一条：`sessionId` / `ok` / `code?` 是三条批量动作的共同形状（`BatchItemResult`）。
export type SessionBulkDeleteItem = BatchItemResult;

export interface SessionBulkDeleteValue {
  readonly items: readonly SessionBulkDeleteItem[];
}

// 长任务的取消面：作业身份由调用方给（页面生成），`cancel` 按它置位。
//
// 两个字段分开写在各自请求上、取消走**独立方法**（不是「同一个方法再来一次」）：remote 是 unary，
// 一次调用跑到结束才返回，中途能插进来的只有另一次调用。
export interface SessionOrganizeRequest {
  readonly jobId?: string;
  // `false` 跳过最后那步 VACUUM（先看回收与统计结果时用）；省略即 `true`。
  readonly vacuum?: boolean;
}

export interface SessionCancelRequest {
  readonly jobId: string;
}

export interface SessionCancelValue {
  // 记下了：在跑就立刻置位；还没起手就记着，下一次带同一 id 的请求一起手即取消。
  readonly cancelled: boolean;
}

// 导入的载荷是 zip 的 base64：remote 只走 JSON，二进制要自己编码。
export interface SessionImportRequest {
  readonly zip: string;
  readonly sessionId?: string;
  // 作业身份：给了就能被 `cancel` 取消；省略即不可取消。
  readonly jobId?: string;
}

export interface SessionImportValue {
  readonly sessionId: string;
}

export interface SessionExportRequest {
  readonly sessionId: string;
}

export interface SessionExportValue {
  readonly filename: string;
  readonly zip: string;
}

// 批量导出的请求与逐条结果：每条一份 zip（里面是上游 format 的 JSONL），失败条带域码。
export interface SessionExportManyRequest {
  readonly sessionIds: readonly string[];
}

export interface SessionExportManyItem extends BatchItemResult {
  // 下载用的文件名（`<sessionId>.zip`）；失败条没有。
  readonly filename?: string | undefined;
  // 单文件 zip 的 base64（remote 只走 JSON）。
  readonly zip?: string | undefined;
}

export interface SessionExportManyValue {
  readonly items: readonly SessionExportManyItem[];
}

// 批量导入的请求与逐条结果：包是 zip 的 base64，失败条带域码（坏包不影响其它包）。
export interface SessionImportManyRequest {
  readonly zips: readonly string[];
  // 作业身份：取消在逐条之间生效（已落成的留着）。
  readonly jobId?: string;
}

export interface SessionImportManyItem extends Omit<BatchItemResult, "sessionId"> {
  // 新建的会话 id；失败条**没有建成**，所以这里是可选（不是空串——空串会把"没有身份"伪装成身份）。
  readonly sessionId?: string | undefined;
  // 包里那份 artifact 的文件名（上游 format 口径）；认不出来时缺省。
  readonly filename?: string | undefined;
}

export interface SessionImportManyValue {
  readonly items: readonly SessionImportManyItem[];
}

// 提交整理的结果：**只回作业身份**（6 GB 库上是十几分钟的动作，同步等它就把页面卡死了）。
// 进度与最终报告走 `sessionAdmin/organizeStatus`。
export interface SessionOrganizeValue {
  readonly jobId: string;
}

// 整理作业的阶段（与页面文案一一对应）。
export type SessionOrganizeStage =
  | "queued"
  | "migrations"
  | "orphans"
  | "stats"
  | "checkpoint"
  | "vacuum"
  | "sessions"
  | "materialize"
  | "prune"
  | "events"
  | "attachments"
  | "done"
  | "failed";

export interface SessionOrganizeStatusRequest {
  readonly jobId: string;
}

// 一次整理作业的状态：阶段 / 已用时 / 是否结束 / 失败码 / 最终报告。
export interface SessionOrganizeStatusValue {
  readonly jobId: string;
  readonly stage: SessionOrganizeStage;
  readonly elapsedMs: number;
  readonly done: boolean;
  // **当前阶段**的进度（每批一次）：页面据此画确定进度条，没有就是不确定态。
  readonly progress?: { readonly done: number; readonly total: number };
  readonly error?: { readonly code: string; readonly message: string };
  readonly report?: SessionOrganizeReportValue;
}

// 库层面的状态（`sessionAdmin/libraryStatus`）：页面据此显示「待迁移」banner 与压缩入口。
export interface SessionLibraryStatusValue {
  // 库身份版本（= SQLite 的 `user_version` / PG 的注释版本）。
  readonly schemaVersion: number;
  // 当前构建期望的结构版本。
  readonly expectedSchemaVersion: number;
  // 账本里没有的离线迁移条数（当前清单里没有离线项，恒 0；入口留给兜底）。
  readonly pendingMigrations: number;
  // 有事件、但回合表为空的会话数（= 「历史会话还没建索引」）。
  readonly unmigratedSessions: number;
  // 可回收字节（`freelist_count × page_size`）：只有 SQLite 给，PG 省略。
  readonly reclaimableBytes?: number;
  // 服务端按阈值算好的「值不值得压缩」：客户端只消费，不自己判。
  readonly vacuumRecommended: boolean;
}

// 压缩数据库的请求：异步作业，身份由调用方给（与整理同一套取消/轮询面）。
export interface SessionVacuumRequest {
  readonly jobId?: string;
}

// 整理的报告（完成之后随状态交回）。
export interface SessionOrganizeReportValue {
  readonly stoppedAgents: number;
  readonly orphanSessions: number;
  // 孤儿候选总数（`orphanSessions` 的分母）。
  readonly orphanSessionCandidates?: number;
  // 其中「因父已删」删掉的 subagent 会话数（含级联）与因「父未知」跳过的数目。
  readonly orphanSubagentSessions?: number;
  readonly skippedUnknownParent?: number;
  readonly orphanEvents: number;
  // 删掉的附件对象数（对象 + alias）；老版本没有这一项。
  readonly orphanAttachments?: number;
  readonly rebuiltSessions: number;
  // 物化了几条继承 / 收掉了几行桥接（整理里「物化 → 收桥接行 → 回收」两步的结果）。
  readonly materializedSessions?: number;
  readonly prunedBridgeRows?: number;
  // 还在等「会话行消失」的软删行数。
  readonly softDeletedPending?: number;
  readonly vacuumed: boolean;
  // 各步毫秒（`migrations` / `orphans` / `stats` / `checkpoint` / `vacuum`）：页面据此显示「用时 X」。
  readonly durations?: Readonly<Record<string, number>>;
  // 压缩动作实际回收的字节（只有 `sessionAdmin/vacuum` 的作业给）。
  readonly reclaimedBytes?: number;
}

// 体检的一条不一致：kind 是检查项，subject 是会话 id 或事件 id，detail 给期望与实际的差。
export interface SessionConsistencyIssue {
  readonly kind: string;
  readonly subject: string;
  readonly detail: string;
}

// 体检报告：只报不修；修法走 repair。
export interface SessionConsistencyValue {
  readonly ok: boolean;
  readonly checked: {
    readonly sessions: number;
    readonly events: number;
    readonly bridges: number;
    readonly usageRows: number;
    readonly countRows: number;
  };
  readonly issues: readonly SessionConsistencyIssue[];
}

// 时间范围的语义键：`all` 不限；`day` / `week` 是本地自然日 / 自然周；`7d` / `30d` / `90d` 是最近 N 个自然日。
export type SessionUsageRange = "all" | "day" | "week" | "7d" | "30d" | "90d";

export interface SessionUsageRequest {
  readonly range?: SessionUsageRange;
}

// 用量回报的形状在**契约层**（数据面的聚合与这里报的是同一份数值形状，一层一个 home）。
// 出口照旧：`./endpoint` 仍然转出这几个名字，wire 面的消费方不必改 import。
export type {
  SessionUsageActivityTotals,
  SessionUsageBucket,
  SessionUsageSessionRow,
  SessionUsageTokenTotals,
  SessionUsageTotals,
  SessionUsageValue,
} from "@morlay/session-rdb/contract";

@RemoteGroup({
  name: "sessionAdmin",
  loadTypertRemote: async () => remoteDescriptorsOf(SessionAdminEndpoint),
})
export class SessionAdminEndpoint {
  @RemoteMethod()
  async rows(_request: SessionRowsRequest): Promise<RemoteResultWire<SessionRowsValue>> {
    throw new Error("sessionAdmin/rows：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async delete(_request: SessionDeleteRequest): Promise<RemoteResultWire<SessionDeleteValue>> {
    throw new Error("sessionAdmin/delete：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async bulkDelete(
    _request: SessionBulkDeleteRequest,
  ): Promise<RemoteResultWire<SessionBulkDeleteValue>> {
    throw new Error("sessionAdmin/bulkDelete：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async import(_request: SessionImportRequest): Promise<RemoteResultWire<SessionImportValue>> {
    throw new Error("sessionAdmin/import：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async export(_request: SessionExportRequest): Promise<RemoteResultWire<SessionExportValue>> {
    throw new Error("sessionAdmin/export：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async exportMany(
    _request: SessionExportManyRequest,
  ): Promise<RemoteResultWire<SessionExportManyValue>> {
    throw new Error("sessionAdmin/exportMany：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async importMany(
    _request: SessionImportManyRequest,
  ): Promise<RemoteResultWire<SessionImportManyValue>> {
    throw new Error("sessionAdmin/importMany：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async organize(
    _request: SessionOrganizeRequest,
  ): Promise<RemoteResultWire<SessionOrganizeValue>> {
    throw new Error("sessionAdmin/organize：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 整理作业的进度：按 jobId 轮询（阶段 / 已用时 / 最终报告）。
  @RemoteMethod()
  async organizeStatus(
    _request: SessionOrganizeStatusRequest,
  ): Promise<RemoteResultWire<SessionOrganizeStatusValue>> {
    throw new Error("sessionAdmin/organizeStatus：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 库层面的状态：待迁移条数 / 未建索引的会话数 / 可回收空间与「值不值得压缩」。
  @RemoteMethod()
  async libraryStatus(): Promise<RemoteResultWire<SessionLibraryStatusValue>> {
    throw new Error("sessionAdmin/libraryStatus：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 压缩数据库（独立动作，不进整理）：异步作业，`checkpoint → vacuum → checkpoint`。
  @RemoteMethod()
  async vacuum(_request: SessionVacuumRequest): Promise<RemoteResultWire<SessionOrganizeValue>> {
    throw new Error("sessionAdmin/vacuum：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 取消一条在飞的作业（导入 / 整理）：它是长任务唯一的中断通道。
  @RemoteMethod()
  async cancel(_request: SessionCancelRequest): Promise<RemoteResultWire<SessionCancelValue>> {
    throw new Error("sessionAdmin/cancel：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async usage(_request: SessionUsageRequest): Promise<RemoteResultWire<SessionUsageValue>> {
    throw new Error("sessionAdmin/usage：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async locate(_request: SessionLocateRequest): Promise<RemoteResultWire<SessionLocateValue>> {
    throw new Error("sessionAdmin/locate：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async repair(_request: SessionRepairRequest): Promise<RemoteResultWire<SessionRepairValue>> {
    throw new Error("sessionAdmin/repair：契约类未实现（宿主侧要在子类里实现它）");
  }

  @RemoteMethod()
  async consistency(): Promise<RemoteResultWire<SessionConsistencyValue>> {
    throw new Error("sessionAdmin/consistency：契约类未实现（宿主侧要在子类里实现它）");
  }
}
