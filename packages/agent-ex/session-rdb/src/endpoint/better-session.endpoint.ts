// `better-session` 组的 REST 契约：基路径 `/api/better-session/v1`，十六条操作按资源（会话 / 导入导出 /
// 维护作业 / 库状态 / 体检 / 用量 / 就地截断）建模。
//
// 两端共用同一份声明：宿主侧实现它（`server/better-session.endpoint.ts`，`onInit` 里 `ApiRouter.attach`），
// 浏览器侧按它消费（`ui/better-session.api.ts` 的 `apiClient(BetterSessionEndpoint, ...)`）。
// 从**契约面**取形状（`@morlay/session-rdb/contract`），不从 `/ui` 取：端点面属宿主半，引 `/ui` 会把
// 上游 client UI 行与它们的 CSS 一路拖进宿主进程。
import { z } from "zod";
import {
  ApiGroup,
  ApiRoute,
  Content,
  HeaderDecl,
  Param,
  type ApiResult,
} from "@morlay/zephyr-app/api";
import {
  BatchItemResultSchema,
  ConsistencyReportSchema,
  RewindOutcomeSchema,
  SessionConflict,
  SessionBadRequest,
  SessionLibraryStatusValueSchema,
  SessionLocateValueSchema,
  SessionNotFound,
  SessionRepairActionSchema,
  SessionRepairValueSchema,
  SessionRowsItemSchema,
  SessionUnprocessable,
  SessionUsageValueSchema,
} from "@morlay/session-rdb/contract";
import type { ConsistencyReport, SessionLocateRequest } from "@morlay/session-rdb/contract";
// 能力面与 wire 面共用的形状（家的理由在各契约文件的头注）：`./endpoint` 照旧转出这些名字。
export type {
  SessionLocateItem,
  SessionLocateRequest,
  SessionLocateValue,
  SessionRepairAction,
  SessionRepairRequest,
  SessionRepairValue,
  SessionRowsItem,
  SessionRowsSearchStage,
  SessionLibraryStatusValue,
} from "@morlay/session-rdb/contract";
export {
  SessionLibraryStatusValueSchema,
  SessionLocateValueSchema,
  SessionRepairActionSchema,
  SessionRepairValueSchema,
  SessionRowsItemSchema,
} from "@morlay/session-rdb/contract";
export type {
  SessionUsageActivityTotals,
  SessionUsageBucket,
  SessionUsageSessionRow,
  SessionUsageTokenTotals,
  SessionUsageTotals,
  SessionUsageValue,
} from "@morlay/session-rdb/contract";
export { SessionUsageValueSchema } from "@morlay/session-rdb/contract";

// —— 形状（zod schema 是 wire 面，类型是两端共用面）——

// 会话行列表的过滤维度：来源与归档状态（两个封闭词表）。
const SessionRowsOriginSchema = z.enum(["human", "subagent"]);
const SessionRowsArchivedSchema = z.enum(["only", "unarchived", "all"]);

// 会话行列表的查询（query 参数逐格写在路由上；这份类型是两端共用的那份形状）。
export interface SessionRowsRequest {
  readonly query?: string | undefined;
  readonly includeSubagents?: boolean | undefined;
  // 结构化过滤：最近活动时间（与列表的 updatedAt 同列）、来源、归档状态。
  readonly updatedAfter?: number | undefined;
  readonly updatedBefore?: number | undefined;
  readonly origin?: "human" | "subagent" | undefined;
  readonly archived?: "only" | "unarchived" | "all" | undefined;
  readonly page?: number | undefined;
  readonly pageSize?: number | undefined;
}

/** `GET /sessions` 的 200 响应：一页会话行（含分页四格与搜索段）。 */
export const SessionRowsValueSchema = z.object({
  items: z.array(SessionRowsItemSchema).readonly(),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  // 实际走的搜索段（prefix / contains / none）：前缀没命中才退全文。
  searchStage: z.enum(["prefix", "contains", "none"]).optional(),
});

export type SessionRowsValue = z.output<typeof SessionRowsValueSchema>;

/** `DELETE /sessions/{sessionId}` 的 200 响应。 */
export const SessionDeleteValueSchema = z.object({ deleted: z.string() });

export type SessionDeleteValue = z.output<typeof SessionDeleteValueSchema>;

// 批量删除的请求与逐条结果：失败项带域码，整批不回滚。
export type SessionBulkDeleteItem = z.output<typeof BatchItemResultSchema>;

/** `DELETE /sessions` 的 200 响应：逐条结果。 */
export const SessionBulkDeleteValueSchema = z.object({
  items: z.array(BatchItemResultSchema).readonly(),
});

export type SessionBulkDeleteValue = z.output<typeof SessionBulkDeleteValueSchema>;

// 批量删除的请求：`DELETE /sessions` 的 query（重复 key 数组）。
export interface SessionBulkDeleteRequest {
  readonly sessionIds: readonly string[];
}

// 导入的载荷是 zip 的 base64：wire 只走 JSON，二进制要自己编码。
export const SessionImportBodySchema = z.object({
  zip: z.string(),
  // 给了就是整段覆盖这个已有会话；省略即新建。
  sessionId: z.string().optional(),
  // 作业身份：给了就能被 `POST /jobs/{jobId}/cancel` 取消；省略即不可取消。
  jobId: z.string().optional(),
});

export type SessionImportRequest = z.output<typeof SessionImportBodySchema>;

/** `POST /session-imports` 的 201 响应。 */
export const SessionImportValueSchema = z.object({ sessionId: z.string() });

export type SessionImportValue = z.output<typeof SessionImportValueSchema>;

// 批量导入的请求与逐条结果：包是 zip 的 base64，失败条带域码（坏包不影响其它包）。
export const SessionImportManyBodySchema = z.object({
  zips: z.array(z.string()).readonly(),
  // 作业身份：取消在逐条之间生效（已落成的留着）。
  jobId: z.string().optional(),
});

export type SessionImportManyRequest = z.output<typeof SessionImportManyBodySchema>;

/** 批量导入的一条：失败条**没有建成**，所以 `sessionId` 是可选的（不是空串）。 */
export const SessionImportManyItemSchema = z.object({
  sessionId: z.string().optional(),
  ok: z.boolean(),
  code: z.string().optional(),
  // 包里那份 artifact 的文件名（上游 format 口径）；认不出来时缺省。
  filename: z.string().optional(),
});

export type SessionImportManyItem = z.output<typeof SessionImportManyItemSchema>;

/** `POST /session-imports/batch` 的 200 响应。 */
export const SessionImportManyValueSchema = z.object({
  items: z.array(SessionImportManyItemSchema).readonly(),
});

export type SessionImportManyValue = z.output<typeof SessionImportManyValueSchema>;

/** `GET /sessions/{sessionId}/export` 的 200 响应：一份单文件 zip 的 base64。 */
export const SessionExportValueSchema = z.object({
  filename: z.string(),
  zip: z.string(),
});

export type SessionExportValue = z.output<typeof SessionExportValueSchema>;

// 批量导出的请求与逐条结果：每条一份 zip（里面是上游 format 的 JSONL），失败条带域码。
export const SessionExportsBodySchema = z.object({
  sessionIds: z.array(z.string()).readonly(),
});

export type SessionExportManyRequest = z.output<typeof SessionExportsBodySchema>;

/** 批量导出的一条：成功带文件名与 zip（base64），失败条只有域码。 */
export const SessionExportManyItemSchema = BatchItemResultSchema.extend({
  filename: z.string().optional(),
  zip: z.string().optional(),
});

export type SessionExportManyItem = z.output<typeof SessionExportManyItemSchema>;

/** `POST /session-exports` 的 200 响应。 */
export const SessionExportManyValueSchema = z.object({
  items: z.array(SessionExportManyItemSchema).readonly(),
});

export type SessionExportManyValue = z.output<typeof SessionExportManyValueSchema>;

// 提交维护作业（整理 / 压缩同一入口）：`kind` 区分，`vacuum` 只对整理有意义。
export const MaintenanceJobBodySchema = z.object({
  kind: z.enum(["organize", "vacuum"]),
  // 作业身份由调用方给（页面生成）：取消按它置位。
  jobId: z.string().optional(),
  // `false` 跳过整理最后那步 VACUUM（先看回收与统计结果时用）；省略即 `true`。
  vacuum: z.boolean().optional(),
});

export type MaintenanceJobRequest = z.output<typeof MaintenanceJobBodySchema>;

// 旧名：整理 / 压缩原本是两个方法，现在同一个入口（`kind` 区分）。
export type SessionOrganizeRequest = MaintenanceJobRequest;
export type SessionVacuumRequest = MaintenanceJobRequest;

/** 提交维护作业的 202 响应：只回作业身份（十几分钟的动作，进度靠轮询）。 */
export const MaintenanceJobValueSchema = z.object({ jobId: z.string() });

export type SessionOrganizeValue = z.output<typeof MaintenanceJobValueSchema>;

// 整理作业的阶段（与页面文案一一对应）。
export const SessionOrganizeStageSchema = z.enum([
  "queued",
  "migrations",
  "orphans",
  "stats",
  "checkpoint",
  "vacuum",
  "sessions",
  "materialize",
  "prune",
  "events",
  "attachments",
  "done",
  "failed",
]);

export type SessionOrganizeStage = z.output<typeof SessionOrganizeStageSchema>;

// 整理的报告（完成后随状态交回）。
export const SessionOrganizeReportValueSchema = z.object({
  stoppedAgents: z.number(),
  orphanSessions: z.number(),
  // 孤儿候选总数（`orphanSessions` 的分母）。
  orphanSessionCandidates: z.number().optional(),
  // 其中「因父已删」删掉的 subagent 会话数（含级联）与因「父未知」跳过的数目。
  orphanSubagentSessions: z.number().optional(),
  skippedUnknownParent: z.number().optional(),
  orphanEvents: z.number(),
  // 删掉的附件对象数（对象 + alias）；老版本没有这一项。
  orphanAttachments: z.number().optional(),
  rebuiltSessions: z.number(),
  // 物化了几条继承 / 收掉了几行桥接（整理里「物化 → 收桥接行 → 回收」两步的结果）。
  materializedSessions: z.number().optional(),
  prunedBridgeRows: z.number().optional(),
  // 还在等「会话行消失」的软删行数（计数查不出时是 null）。
  softDeletedPending: z.number().nullable().optional(),
  vacuumed: z.boolean(),
  // 各步毫秒：页面据此显示「用时 X」。
  durations: z.record(z.string(), z.number()).readonly().optional(),
  // 压缩动作实际回收的字节（只有压缩作业给）。
  reclaimedBytes: z.number().optional(),
});

export type SessionOrganizeReportValue = z.output<typeof SessionOrganizeReportValueSchema>;

/** `GET /maintenance-jobs/{jobId}` 的 200 响应：一次作业的状态。 */
export const SessionOrganizeStatusValueSchema = z.object({
  jobId: z.string(),
  stage: SessionOrganizeStageSchema,
  elapsedMs: z.number(),
  done: z.boolean(),
  // 当前阶段的进度（每批一次）：页面据此画确定进度条，没有就是不确定态。
  progress: z.object({ done: z.number(), total: z.number() }).optional(),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
  report: SessionOrganizeReportValueSchema.optional(),
});

export type SessionOrganizeStatusValue = z.output<typeof SessionOrganizeStatusValueSchema>;

/** `POST /jobs/{jobId}/cancel` 的 200 响应：记下了。 */
export const SessionCancelValueSchema = z.object({ cancelled: z.boolean() });

export type SessionCancelValue = z.output<typeof SessionCancelValueSchema>;

// 体检报告（`GET /consistency` 的 200 响应）：只报不修。
export type SessionConsistencyValue = ConsistencyReport;

// 时间范围的语义键：`all` 不限；`day` / `week` 是本地自然日 / 自然周；`7d` / `30d` / `90d` 是最近 N 个自然日。
export type SessionUsageRange = "all" | "day" | "week" | "7d" | "30d" | "90d";

// `GET /usage` 的 query：省略即 `all`。wire 上收任意字符串（未知范围由宿主按域码拒绝，不静默降级）。
export interface SessionUsageRequest {
  readonly range?: string | undefined;
}

// 事件定位的 query（`GET /sessions/{sessionId}/events`）：与能力面的 `SessionLocateRequest` 同形（会话身份在路径上）。
export type SessionLocateQuery = Omit<SessionLocateRequest, "sessionId">;

// 修复请求的 body：`action` 收封闭词表（未知动作由载体按 400 拒；存储面自己的同名校验仍在）。
export const SessionRepairBodySchema = z.object({ action: SessionRepairActionSchema });

export type SessionRepairBody = z.output<typeof SessionRepairBodySchema>;

// 一次截断的请求体（会话身份在路径上）。三种锚点恰好给一个，`replay` / `restore` 说的是收尾。
export const SessionRewindBodySchema = z
  .object({
    // 保留 `[0, atSeq)`，软删 `[atSeq, head]`。**不含**切点（与 fork 的 `atSeq` 相反）。
    atSeq: z.number().int().min(0).optional(),
    // 撤回这条消息（消息自身的 seq）：切点、重放范围与闭合由宿主从日志算。
    eventSeq: z.number().int().min(0).optional(),
    // 撤回这条**消息**（消息身份）：宿主按它在日志里找出那条消息自己的 seq。
    retractedUserMessageId: z.string().min(1).optional(),
    // 这次动作要不要把内容**重放**回会话（重试那一支）；缺省不重放（编辑：原文只回填输入框）。
    replay: z.boolean().optional(),
    // 恢复：把最近一批软删的行还回来（seq 已被新事件占用则拒绝）。
    restore: z.boolean().optional(),
  })
  .refine(
    (body) =>
      [body.atSeq, body.eventSeq, body.retractedUserMessageId].filter(
        (value) => value !== undefined,
      ).length === 1,
    {
      error:
        "atSeq（裸截断）/ eventSeq（撤回这条消息）/ retractedUserMessageId（按消息身份撤回）恰好给一个",
    },
  );

export type SessionRewindBody = z.output<typeof SessionRewindBodySchema>;

/** 被撤回的那条消息：文本与原始内容块。 */
export const RetractedMessageSchema = z.object({
  // 全部文本块按原顺序以空行拼接（编辑：回填输入框）。
  text: z.string(),
  // 原始内容块（重试：原样重放；形状由消费方逐字段校验，不在这里断言）。
  content: z.array(z.unknown()).readonly(),
});

export type RetractedMessage = z.output<typeof RetractedMessageSchema>;

/** `POST /sessions/{sessionId}/rewind` 的 200 响应：写口的结果加上被撤回的那条消息。 */
export const SessionRewindValueSchema = RewindOutcomeSchema.extend({
  retracted: RetractedMessageSchema.optional(),
});

export type SessionRewindValue = z.output<typeof SessionRewindValueSchema>;

// 旧名：`sessionId` 在旧契约里与锚点同一个对象（REST 面把它拆成 path 与 body）。
export type SessionRewindRequest = SessionRewindBody & { readonly sessionId: string };

// `better-session` 组：会话管理页（列表 / 删除 / 导入导出 / 整理 / 用量 / 定位 / 修复）与就地截断。
// 每个方法的 operationId 就是方法名，也是浏览器 `apiClient` 上的键。
@ApiGroup("better-session", "v1", {
  summary: "better-session 会话管理与编辑",
  description:
    "会话的 RDB 管理面（列表 / 删除 / 导入导出 / 维护作业 / 库状态 / 用量 / 定位 / 修复）与就地截断。",
  tags: [
    { name: "sessions", description: "会话资源与就地截断" },
    { name: "imports", description: "导入（单条 / 批量）" },
    { name: "exports", description: "导出（单条 / 批量）" },
    { name: "jobs", description: "维护作业（整理 / 压缩）与取消" },
    { name: "library", description: "库状态、体检与用量" },
  ],
})
export abstract class BetterSessionEndpoint {
  // —— 会话 ——

  @ApiRoute({
    method: "GET",
    path: "/sessions",
    summary: "会话行列表",
    tags: ["sessions"],
    input: {
      query: Param.Query.Optional(z.string()),
      includeSubagents: Param.Query.Optional(z.boolean()),
      updatedAfter: Param.Query.Optional(z.number()),
      updatedBefore: Param.Query.Optional(z.number()),
      origin: Param.Query.Optional(SessionRowsOriginSchema),
      archived: Param.Query.Optional(SessionRowsArchivedSchema),
      page: Param.Query.Optional(z.number()),
      pageSize: Param.Query.Optional(z.number()),
    },
    output: Content.Json(SessionRowsValueSchema),
    errors: [SessionBadRequest],
  })
  async listSessions(_params: SessionRowsRequest): Promise<ApiResult<SessionRowsValue>> {
    throw new Error("GET /sessions：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "DELETE",
    path: "/sessions/{sessionId}",
    summary: "删除一个会话",
    tags: ["sessions"],
    input: { sessionId: Param.Path(z.string()) },
    output: Content.Json(SessionDeleteValueSchema),
    errors: [SessionNotFound, SessionConflict, SessionUnprocessable],
  })
  async deleteSession(_params: { sessionId: string }): Promise<ApiResult<SessionDeleteValue>> {
    throw new Error("DELETE /sessions/{sessionId}：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "DELETE",
    path: "/sessions",
    summary: "批量删除会话（逐条结算，整批不回滚）",
    tags: ["sessions"],
    input: { sessionIds: Param.Query(z.array(z.string()).readonly()) },
    output: Content.Json(SessionBulkDeleteValueSchema),
    errors: [SessionBadRequest],
  })
  async bulkDeleteSessions(
    _params: SessionBulkDeleteRequest,
  ): Promise<ApiResult<SessionBulkDeleteValue>> {
    throw new Error("DELETE /sessions：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "POST",
    path: "/sessions/{sessionId}/rewind",
    summary: "就地截断 / 撤回 / 恢复",
    tags: ["sessions"],
    input: {
      sessionId: Param.Path(z.string()),
      body: Content.Json(SessionRewindBodySchema),
    },
    output: Content.Json(SessionRewindValueSchema),
    errors: [SessionBadRequest, SessionNotFound, SessionConflict, SessionUnprocessable],
  })
  async rewindSession(_params: {
    sessionId: string;
    body: SessionRewindBody;
  }): Promise<ApiResult<SessionRewindValue>> {
    throw new Error("POST /sessions/{sessionId}/rewind：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "POST",
    path: "/sessions/{sessionId}/repairs",
    summary: "修复一个坏会话",
    tags: ["sessions"],
    input: {
      sessionId: Param.Path(z.string()),
      body: Content.Json(SessionRepairBodySchema),
    },
    output: Content.Json(SessionRepairValueSchema),
    errors: [SessionBadRequest, SessionNotFound, SessionConflict, SessionUnprocessable],
  })
  async repairSession(_params: {
    sessionId: string;
    body: SessionRepairBody;
  }): Promise<ApiResult<z.output<typeof SessionRepairValueSchema>>> {
    throw new Error("POST /sessions/{sessionId}/repairs：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "GET",
    path: "/sessions/{sessionId}/events",
    summary: "事件定位",
    tags: ["sessions"],
    input: {
      sessionId: Param.Path(z.string()),
      text: Param.Query.Optional(z.string()),
      types: Param.Query.Optional(z.array(z.string()).readonly()),
      role: Param.Query.Optional(z.string()),
      name: Param.Query.Optional(z.string()),
      fromTime: Param.Query.Optional(z.number()),
      toTime: Param.Query.Optional(z.number()),
      fromSeq: Param.Query.Optional(z.number()),
      toSeq: Param.Query.Optional(z.number()),
      limit: Param.Query.Optional(z.number()),
    },
    output: Content.Json(SessionLocateValueSchema),
    errors: [SessionBadRequest, SessionNotFound],
  })
  async locateSessionEvents(
    _params: SessionLocateQuery & { sessionId: string },
  ): Promise<ApiResult<z.output<typeof SessionLocateValueSchema>>> {
    throw new Error("GET /sessions/{sessionId}/events：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "GET",
    path: "/sessions/{sessionId}/export",
    summary: "导出一个会话（单文件 zip 的 base64）",
    tags: ["exports"],
    input: { sessionId: Param.Path(z.string()) },
    output: Content.Json(SessionExportValueSchema),
    errors: [SessionNotFound],
  })
  async exportSession(_params: { sessionId: string }): Promise<ApiResult<SessionExportValue>> {
    throw new Error("GET /sessions/{sessionId}/export：契约类未实现（宿主侧要在子类里实现它）");
  }

  // —— 导入导出（批量）——

  @ApiRoute({
    method: "POST",
    path: "/session-imports",
    summary: "导入一个会话",
    tags: ["imports"],
    input: { body: Content.Json(SessionImportBodySchema) },
    output: {
      content: Content.Json(SessionImportValueSchema, { status: 201 }),
      headers: {
        Location: HeaderDecl(z.string(), {
          description: "新会话的位置（`/api/better-session/v1/sessions/{sessionId}`）",
        }),
      },
    },
    errors: [SessionBadRequest, SessionConflict, SessionUnprocessable],
  })
  async createSessionImport(_params: {
    body: SessionImportRequest;
  }): Promise<ApiResult<SessionImportValue>> {
    throw new Error("POST /session-imports：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "POST",
    path: "/session-imports/batch",
    summary: "批量导入（逐条结算，坏包不影响其它包）",
    tags: ["imports"],
    input: { body: Content.Json(SessionImportManyBodySchema) },
    output: Content.Json(SessionImportManyValueSchema),
    errors: [SessionBadRequest],
  })
  async createSessionImportsBatch(_params: {
    body: SessionImportManyRequest;
  }): Promise<ApiResult<SessionImportManyValue>> {
    throw new Error("POST /session-imports/batch：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "POST",
    path: "/session-exports",
    summary: "批量导出（逐条结算）",
    tags: ["exports"],
    input: { body: Content.Json(SessionExportsBodySchema) },
    output: Content.Json(SessionExportManyValueSchema),
    errors: [SessionBadRequest],
  })
  async exportSessions(_params: {
    body: SessionExportManyRequest;
  }): Promise<ApiResult<SessionExportManyValue>> {
    throw new Error("POST /session-exports：契约类未实现（宿主侧要在子类里实现它）");
  }

  // —— 维护作业 ——

  @ApiRoute({
    method: "POST",
    path: "/maintenance-jobs",
    summary: "提交维护作业（整理 / 压缩）",
    tags: ["jobs"],
    input: { body: Content.Json(MaintenanceJobBodySchema) },
    output: {
      content: Content.Json(MaintenanceJobValueSchema, { status: 202 }),
      headers: {
        Location: HeaderDecl(z.string(), {
          description: "作业状态的位置（`/api/better-session/v1/maintenance-jobs/{jobId}`）",
        }),
      },
    },
    errors: [SessionBadRequest],
  })
  async createMaintenanceJob(_params: {
    body: MaintenanceJobRequest;
  }): Promise<ApiResult<SessionOrganizeValue>> {
    throw new Error("POST /maintenance-jobs：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "GET",
    path: "/maintenance-jobs/{jobId}",
    summary: "维护作业的状态（轮询）",
    tags: ["jobs"],
    input: { jobId: Param.Path(z.string()) },
    output: Content.Json(SessionOrganizeStatusValueSchema),
    errors: [SessionNotFound],
  })
  async getMaintenanceJob(_params: {
    jobId: string;
  }): Promise<ApiResult<SessionOrganizeStatusValue>> {
    throw new Error("GET /maintenance-jobs/{jobId}：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "POST",
    path: "/jobs/{jobId}/cancel",
    summary: "取消一条作业（导入 / 整理）",
    tags: ["jobs"],
    input: { jobId: Param.Path(z.string()) },
    output: Content.Json(SessionCancelValueSchema),
    errors: [SessionBadRequest],
  })
  async cancelJob(_params: { jobId: string }): Promise<ApiResult<SessionCancelValue>> {
    throw new Error("POST /jobs/{jobId}/cancel：契约类未实现（宿主侧要在子类里实现它）");
  }

  // —— 库状态、体检与用量 ——

  @ApiRoute({
    method: "GET",
    path: "/library",
    summary: "库层面的状态",
    tags: ["library"],
    input: {},
    output: Content.Json(SessionLibraryStatusValueSchema),
  })
  async getLibraryStatus(_params: {}): Promise<
    ApiResult<z.output<typeof SessionLibraryStatusValueSchema>>
  > {
    throw new Error("GET /library：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "GET",
    path: "/consistency",
    summary: "一致性体检（只报不修）",
    tags: ["library"],
    input: {},
    output: Content.Json(ConsistencyReportSchema),
  })
  async getConsistency(_params: {}): Promise<ApiResult<z.output<typeof ConsistencyReportSchema>>> {
    throw new Error("GET /consistency：契约类未实现（宿主侧要在子类里实现它）");
  }

  @ApiRoute({
    method: "GET",
    path: "/usage",
    summary: "用量统计",
    tags: ["library"],
    input: { range: Param.Query.Optional(z.string()) },
    output: Content.Json(SessionUsageValueSchema),
    errors: [SessionBadRequest],
  })
  async getUsage(
    _params: SessionUsageRequest,
  ): Promise<ApiResult<z.output<typeof SessionUsageValueSchema>>> {
    throw new Error("GET /usage：契约类未实现（宿主侧要在子类里实现它）");
  }
}
