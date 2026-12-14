// 浏览器半的外部形状守卫：上游 remote 的应答、`session/projections` 的原文、作用域里的服务，
// 都是**没有类型面的 JSON 或私有内存**——读它们只能先判「是不是一条记录」，再按字段收窄。
//
// 为什么不复用 `src/data/record.ts`：`data` 是宿主半（数据库面），浏览器半不跨面引它。这里只有两个十行
// 以内的纯函数，各自一份比一条跨面的依赖边更便宜（同一口径：数组也算对象，但它没有「字段」可言，排除）。
import type {
  SessionBulkDeleteItem,
  SessionBulkDeleteValue,
  SessionExportManyItem,
  SessionExportManyValue,
  SessionExportValue,
  SessionImportManyItem,
  SessionImportManyValue,
  SessionImportValue,
  SessionRowsItem,
  SessionUsageBucket,
  SessionUsageSessionRow,
  SessionUsageTotals,
  SessionUsageValue,
} from "@morlay/session-rdb/endpoint";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 记录视图（不抛）：值已经有声明类型时用它——直接 `isRecord(值)` 只会得到「声明类型 & 记录」的交集，
 * 字段读出来还是声明类型。`unknown` 进、记录出，才是线上那一段 JSON 的样子。
 *
 * @param value - 待判的值。
 * @returns 同一个对象的记录视图；不是对象时 `undefined`。
 */
export function recordView(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

// ---- wire 值的校验器（`sessionAdmin/*` 的 value） ----------------------------------------
//
// 只判**这一层真正要读的格子**：客户端从 remote 拿回来的是 `unknown`，页面要哪几格就判哪几格，
// 判不过就返回 `undefined` 由调用方折成「响应不可用」——不是「是对象就收下」。

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isTextOrUndefined(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

/** 一条会话行（列表页读的八格）。 */
export function isSessionRowsItem(value: unknown): value is SessionRowsItem {
  const item = recordView(value);
  if (item === undefined) return false;
  return (
    isText(item["sessionId"]) &&
    isTextOrNull(item["title"]) &&
    isTextOrNull(item["origin"]) &&
    isTextOrNull(item["cwd"]) &&
    typeof item["createdAt"] === "number" &&
    typeof item["updatedAt"] === "number" &&
    typeof item["archived"] === "boolean" &&
    isTextOrNull(item["workspace"])
  );
}

/** 一批行：整批都合格才算（不合格的条目不能悄悄丢掉——那是「少了几行」的静默）。 */
export function rowsItemsOf(value: unknown): readonly SessionRowsItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.every(isSessionRowsItem) ? value : undefined;
}

/** 批量动作的一条（`BatchItemResult`：哪一条、成不成、失败时哪个域码）。 */
function isBatchItem(value: unknown): value is SessionBulkDeleteItem {
  const item = recordView(value);
  if (item === undefined) return false;
  return (
    isText(item["sessionId"]) && typeof item["ok"] === "boolean" && isTextOrUndefined(item["code"])
  );
}

/** 批量删除的结果。 */
export function bulkDeleteValueOf(value: unknown): SessionBulkDeleteValue | undefined {
  const items = recordView(value)?.["items"];
  if (!Array.isArray(items) || !items.every(isBatchItem)) return undefined;
  return { items };
}

/** 单条导出的结果（下载要的那两格）。 */
export function exportValueOf(value: unknown): SessionExportValue | undefined {
  const record = recordView(value);
  if (record === undefined) return undefined;
  const filename = record["filename"];
  const zip = record["zip"];
  return isText(filename) && isText(zip) ? { filename, zip } : undefined;
}

// 批量导出的一条：共同三格 + 下载要的文件名与正文（失败条没有）。
function isExportManyItem(value: unknown): value is SessionExportManyItem {
  if (!isBatchItem(value)) return false;
  const item = recordView(value);
  return (
    item !== undefined && isTextOrUndefined(item["filename"]) && isTextOrUndefined(item["zip"])
  );
}

/** 批量导出的结果。 */
export function exportManyValueOf(value: unknown): SessionExportManyValue | undefined {
  const items = recordView(value)?.["items"];
  if (!Array.isArray(items) || !items.every(isExportManyItem)) return undefined;
  return { items };
}

// 批量导入的一条：成功条带新建的会话 id 与 artifact 名，失败条只有码（`sessionId` 是可选的，不是空串）。
function isImportManyItem(value: unknown): value is SessionImportManyItem {
  const item = recordView(value);
  if (item === undefined) return false;
  return (
    typeof item["ok"] === "boolean" &&
    isTextOrUndefined(item["code"]) &&
    isTextOrUndefined(item["sessionId"]) &&
    isTextOrUndefined(item["filename"])
  );
}

/** 批量导入的结果。 */
export function importManyValueOf(value: unknown): SessionImportManyValue | undefined {
  const items = recordView(value)?.["items"];
  if (!Array.isArray(items) || !items.every(isImportManyItem)) return undefined;
  return { items };
}

/** 单条导入的结果（新建出来的会话 id）。 */
export function importValueOf(value: unknown): SessionImportValue | undefined {
  const sessionId = recordView(value)?.["sessionId"];
  return isText(sessionId) ? { sessionId } : undefined;
}

// 整理作业的提交结果：只有作业身份（6 GB 库上整理是十几分钟，提交即返回）。
export function organizeJobOf(value: unknown): { readonly jobId: string } | undefined {
  const jobId = recordView(value)?.["jobId"];
  return isText(jobId) ? { jobId } : undefined;
}

// 整理作业的阶段（与页面文案一一对应）：认不出来的阶段当 undefined（页面回退到「整理中」）。
const ORGANIZE_STAGES = new Set([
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

// 数据整理的报告：各项计数 + 压缩标记 + 各步耗时（缺格就是没做完，不交给页面）。
export interface OrganizeReport {
  readonly stoppedAgents: number;
  readonly orphanSessions: number;
  readonly orphanEvents: number;
  readonly orphanAttachments?: number;
  readonly rebuiltSessions: number;
  readonly materializedSessions?: number;
  readonly prunedBridgeRows?: number;
  readonly vacuumed: boolean;
  readonly durations?: Readonly<Record<string, number>>;
  // 压缩动作实际回收的字节（只有压缩作业给）。
  readonly reclaimedBytes?: number;
}

// 库层面的状态（`sessionAdmin/libraryStatus`）：banner 与压缩入口都从它判。
export interface LibraryStatus {
  readonly schemaVersion: number;
  readonly expectedSchemaVersion: number;
  readonly pendingMigrations: number;
  readonly unmigratedSessions: number;
  readonly reclaimableBytes?: number;
  readonly vacuumRecommended: boolean;
}

/**
 * 库层面的状态：待迁移 / 未建索引的会话数缺一不可（缺了就当没有状态，页面不显示 banner）。
 * @param value - `libraryStatus` 的原值。
 * @returns 状态；形状不对时 undefined。
 */
export function libraryStatusOf(value: unknown): LibraryStatus | undefined {
  const record = recordView(value);
  if (record === undefined) return undefined;
  const schemaVersion = record["schemaVersion"];
  const expectedSchemaVersion = record["expectedSchemaVersion"];
  const pendingMigrations = record["pendingMigrations"];
  const unmigratedSessions = record["unmigratedSessions"];
  const reclaimableBytes = record["reclaimableBytes"];
  const vacuumRecommended = record["vacuumRecommended"];
  if (
    typeof schemaVersion !== "number" ||
    typeof expectedSchemaVersion !== "number" ||
    typeof pendingMigrations !== "number" ||
    typeof unmigratedSessions !== "number" ||
    typeof vacuumRecommended !== "boolean"
  ) {
    return undefined;
  }
  return {
    schemaVersion,
    expectedSchemaVersion,
    pendingMigrations,
    unmigratedSessions,
    vacuumRecommended,
    ...(typeof reclaimableBytes === "number" ? { reclaimableBytes } : {}),
  };
}

// 一次作业的状态（页面轮询它）：阶段 / 已用时 / 完成 / 失败码 / 报告。
export interface OrganizeStatus {
  readonly jobId: string;
  readonly stage: string;
  readonly elapsedMs: number;
  readonly done: boolean;
  /**
   * 当前阶段的**阶段内进度**（已处理 / 总数）：每批更新一次。
   *
   * 没有它就是「这个阶段算不出分母」（例如迁移、checkpoint），页面退回不确定态。
   */
  readonly progress?: { readonly done: number; readonly total: number };
  readonly code?: string;
  readonly report?: OrganizeReport;
}

/**
 * 数据整理的报告（status.report）：四项计数必须齐，缺一格就不交给页面。
 * @param value - status.report 的原值。
 * @returns 报告；形状不对时 undefined。
 */
export function organizeValueOf(value: unknown): OrganizeReport | undefined {
  const record = recordView(value);
  if (record === undefined) return undefined;
  const stoppedAgents = record["stoppedAgents"];
  const orphanSessions = record["orphanSessions"];
  const orphanEvents = record["orphanEvents"];
  const rebuiltSessions = record["rebuiltSessions"];
  const vacuumed = record["vacuumed"];
  if (
    typeof stoppedAgents !== "number" ||
    typeof orphanSessions !== "number" ||
    typeof orphanEvents !== "number" ||
    typeof rebuiltSessions !== "number" ||
    typeof vacuumed !== "boolean"
  ) {
    return undefined;
  }
  const orphanAttachments = record["orphanAttachments"];
  const durations = organizeDurationsOf(record["durations"]);
  const reclaimedBytes = record["reclaimedBytes"];
  return {
    stoppedAgents,
    orphanSessions,
    orphanEvents,
    rebuiltSessions,
    vacuumed,
    ...(typeof orphanAttachments === "number" ? { orphanAttachments } : {}),
    ...(typeof reclaimedBytes === "number" ? { reclaimedBytes } : {}),
    ...(durations === undefined ? {} : { durations }),
  };
}

// 各步耗时（四格数字）：任一格缺失就当没给（页面只显示「整理用时」那一句整体）。
function organizeDurationsOf(
  value: unknown,
): Readonly<Record<"migrations" | "orphans" | "stats" | "vacuum", number>> | undefined {
  const record = recordView(value);
  if (record === undefined) return undefined;
  const migrations = record["migrations"];
  const orphans = record["orphans"];
  const stats = record["stats"];
  const vacuum = record["vacuum"];
  if (
    typeof migrations !== "number" ||
    typeof orphans !== "number" ||
    typeof stats !== "number" ||
    typeof vacuum !== "number"
  ) {
    return undefined;
  }
  return { migrations, orphans, stats, vacuum };
}

/**
 * 整理作业的状态（`sessionAdmin/organizeStatus` 的返回值）。
 * @param value - 原值。
 * @returns 状态；缺关键格时 undefined。
 */
/**
 * 阶段内进度：两格都必须是**非负整数**且 `done ≤ total`（`total` 为 0 时 `done` 也必须是 0）。
 *
 * 判据从严：进度条画反了比没有进度条更糟——分母小于分子时宁可退回不确定态。
 * @param value - `status.progress` 的原值。
 * @returns 进度；形状不对时 undefined。
 */
export function organizeProgressOf(
  value: unknown,
): { readonly done: number; readonly total: number } | undefined {
  const record = recordView(value);
  if (record === undefined) return undefined;
  const done = record["done"];
  const total = record["total"];
  if (typeof done !== "number" || typeof total !== "number") return undefined;
  if (!Number.isInteger(done) || !Number.isInteger(total)) return undefined;
  if (done < 0 || total < 0 || done > total) return undefined;
  return { done, total };
}

export function organizeStatusOf(value: unknown): OrganizeStatus | undefined {
  const record = recordView(value);
  if (record === undefined) return undefined;
  const jobId = record["jobId"];
  const stage = record["stage"];
  const elapsedMs = record["elapsedMs"];
  const done = record["done"];
  if (
    !isText(jobId) ||
    !isText(stage) ||
    typeof elapsedMs !== "number" ||
    typeof done !== "boolean"
  ) {
    return undefined;
  }
  if (!ORGANIZE_STAGES.has(stage)) return undefined;
  const error = recordView(record["error"]);
  const code = error?.["code"];
  const report = record["report"] === undefined ? undefined : organizeValueOf(record["report"]);
  const progress = organizeProgressOf(record["progress"]);
  return {
    jobId,
    stage,
    elapsedMs,
    done,
    ...(progress === undefined ? {} : { progress }),
    ...(isText(code) ? { code } : {}),
    ...(report === undefined ? {} : { report }),
  };
}

// 一份用量总数（九格数字）：页面按它们排版，缺一格就是错数。
function isUsageTotals(value: unknown): value is SessionUsageTotals {
  const totals = recordView(value);
  if (totals === undefined) return false;
  return USAGE_TOTAL_FIELDS.every((field) => typeof totals[field] === "number");
}

const USAGE_TOTAL_FIELDS = [
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "reasoningTokens",
  "totalTokens",
  "turns",
  "steps",
  "userInputs",
  "toolCalls",
] as const;

// 一份用量桶：token 五格 + 归属四格。
function isUsageBucket(value: unknown): value is SessionUsageBucket {
  const bucket = recordView(value);
  if (bucket === undefined) return false;
  return (
    USAGE_TOKEN_FIELDS.every((field) => typeof bucket[field] === "number") &&
    isText(bucket["day"]) &&
    isTextOrNull(bucket["provider"]) &&
    isTextOrNull(bucket["model"]) &&
    typeof bucket["subagent"] === "boolean"
  );
}

const USAGE_TOKEN_FIELDS = [
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "reasoningTokens",
  "totalTokens",
] as const;

// 一条按会话的用量行：总数九格 + 身份四格。
function isUsageSessionRow(value: unknown): value is SessionUsageSessionRow {
  const row = recordView(value);
  if (row === undefined || !isUsageTotals(row)) return false;
  return (
    isText(row["sessionId"]) &&
    isTextOrNull(row["title"]) &&
    typeof row["subagent"] === "boolean" &&
    typeof row["archived"] === "boolean"
  );
}

/** 用量回报（总量 / 其中子代理 / 人类、按天 × 模型的桶、按会话的行）。 */
export function usageValueOf(value: unknown): SessionUsageValue | undefined {
  const record = recordView(value);
  if (record === undefined) return undefined;
  const { totals, subagent, human, buckets, sessions } = record;
  if (!isUsageTotals(totals) || !isUsageTotals(subagent) || !isUsageTotals(human)) return undefined;
  if (!Array.isArray(buckets) || !buckets.every(isUsageBucket)) return undefined;
  if (!Array.isArray(sessions) || !sessions.every(isUsageSessionRow)) return undefined;
  return { totals, subagent, human, buckets, sessions };
}
