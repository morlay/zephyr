// 会话管理 REST 面的**载荷形状**（列表 / 定位 / 修复 / 库状态）：wire、进程内端口与界面的读口共用同一份。
//
// 为什么在契约面：这些形状既是端点面的 wire 载荷，也是能力面（`session-rdb-store.contract.ts` 的
// `locateEvents` / `repairSession` / 行查询）的签名。契约面引端点面（`contract→endpoint`）在面矩阵里是红，
// 端点面引契约面才是允许的那条边——所以形状的 home 在这里，端点面反过来从契约面取。
import { z } from "zod";

/**
 * 库层面的状态（`GET /library`）：页面据此显示「待迁移」banner 与压缩入口。
 *
 * 家的理由：它既是 wire 载荷，也是能力面（`session-rdb-store.contract.ts`）的返回值——
 * 端点面引契约面才是允许的那条边。
 */
export interface SessionLibraryStatusValue {
  /** 库身份版本（= SQLite 的 `user_version` / PG 的注释版本）。 */
  readonly schemaVersion: number;
  /** 当前构建期望的结构版本。 */
  readonly expectedSchemaVersion: number;
  /** 账本里没有的离线迁移条数（迁移现在都在打开路径上，清单里没有离线项，恒 0；入口留给兜底）。 */
  readonly pendingMigrations: number;
  /** 有事件、但回合表为空的会话数（= 「历史会话还没建索引」）。 */
  readonly unmigratedSessions: number;
  /** 可回收字节（`freelist_count × page_size`）：只有 SQLite 给，PG 省略。 */
  readonly reclaimableBytes?: number | undefined;
  /** 服务端按阈值算好的「值不值得压缩」：客户端只消费，不自己判。 */
  readonly vacuumRecommended: boolean;
}

/** 一次压缩数据库的结果：各步毫秒 + 实际回收的字节（页面显示「回收 X MB」）。 */
export interface SessionVacuumResult {
  readonly reclaimedBytes: number;
  readonly durations: Readonly<Record<string, number>>;
}

/** 一条会话行：完整语料（含归档）+ 标题 + 最后活动时间。 */
export interface SessionRowsItem {
  readonly sessionId: string;
  readonly title: string | null;
  readonly origin: string | null;
  readonly cwd: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly archived: boolean;
  readonly workspace: string | null;
}

/**
 * 两段式搜索**实际走的段**：前缀（范围比较）/ 全文（LIKE %x%）/ 没走（没有搜索词，只过滤不搜）。
 *
 * 家的理由：它是 wire 上的字段（`rows` 的返回值），两端与进程内端口都要用同一份——
 * 以前端点、契约、行查询、宿主列表各抄一份联合类型，改一处就漂。
 */
export type SessionRowsSearchStage = "prefix" | "contains" | "none";

/** 事件定位的查询：文本走 LIKE（大小写不敏感），其余是列上的等值 / 区间；seq 窗口是闭区间 [fromSeq, toSeq]。 */
export interface SessionLocateRequest {
  readonly sessionId: string;
  /** 命中文本：事件行原文 LIKE %text%（大小写不敏感）。 */
  readonly text?: string;
  readonly types?: readonly string[];
  readonly role?: string;
  readonly name?: string;
  /** 事件时间的闭区间。 */
  readonly fromTime?: number;
  readonly toTime?: number;
  /** seq 窗口的闭区间；省略即整段日志。越界与两端颠倒都是显式失败（SESSION_QUERY_INVALID_WINDOW）。 */
  readonly fromSeq?: number;
  readonly toSeq?: number;
  readonly limit?: number;
}

/** 一条命中：定位只回序号与命中片段，不搬整段事件体。 */
export interface SessionLocateItem {
  readonly seq: number;
  readonly type: string;
  /** 事件行上的角色 / 名字列（没有时是 null）。 */
  readonly role: string | null;
  readonly name: string | null;
  readonly time: number;
  /** 命中片段：优先取事件语义文本，读不出来时退回到事件行原文。 */
  readonly snippet: string;
}

export interface SessionLocateValue {
  readonly sessionId: string;
  readonly items: readonly SessionLocateItem[];
  /** 命中的总条数（不受 limit 影响）。 */
  readonly total: number;
  /** 这次查询生效的 seq 窗口。 */
  readonly window: { readonly fromSeq: number; readonly toSeq: number };
}

/** 坏会话的三个修法：丢坏尾部（只保留最后一个可读边界之前）/ 整段重写 / 删除（走现有删除守卫）。 */
export type SessionRepairAction = "drop-tail" | "rewrite" | "delete";

export interface SessionRepairRequest {
  readonly sessionId: string;
  readonly action: SessionRepairAction;
}

export interface SessionRepairValue {
  readonly sessionId: string;
  readonly action: SessionRepairAction;
  /** 修完仍在日志里的事件条数 / 被丢弃的事件条数（删除修法丢掉整条会话）。 */
  readonly keptEvents: number;
  readonly droppedEvents: number;
}

// —— wire 形状（zod）——

/** `SessionLibraryStatusValue` 的 schema（`GET /library` 的 200 响应）。 */
export const SessionLibraryStatusValueSchema = z.object({
  schemaVersion: z.number(),
  expectedSchemaVersion: z.number(),
  pendingMigrations: z.number(),
  unmigratedSessions: z.number(),
  reclaimableBytes: z.number().optional(),
  vacuumRecommended: z.boolean(),
});

/** `SessionVacuumResult` 的 schema。 */
export const SessionVacuumResultSchema = z.object({
  reclaimedBytes: z.number(),
  durations: z.record(z.string(), z.number()).readonly(),
});

/** `SessionRowsItem` 的 schema（`GET /sessions` 的 items 元素）。 */
export const SessionRowsItemSchema = z.object({
  sessionId: z.string(),
  title: z.string().nullable(),
  origin: z.string().nullable(),
  cwd: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
  archived: z.boolean(),
  workspace: z.string().nullable(),
});

/** `SessionLocateItem` 的 schema。 */
export const SessionLocateItemSchema = z.object({
  seq: z.number(),
  type: z.string(),
  role: z.string().nullable(),
  name: z.string().nullable(),
  time: z.number(),
  snippet: z.string(),
});

/** `SessionLocateValue` 的 schema（`GET /sessions/{sessionId}/events` 的 200 响应）。 */
export const SessionLocateValueSchema = z.object({
  sessionId: z.string(),
  items: z.array(SessionLocateItemSchema).readonly(),
  total: z.number(),
  window: z.object({ fromSeq: z.number(), toSeq: z.number() }),
});

/** `SessionRepairAction` 的 schema。 */
export const SessionRepairActionSchema = z.enum(["drop-tail", "rewrite", "delete"]);

/** `SessionRepairValue` 的 schema（`POST /sessions/{sessionId}/repairs` 的 200 响应）。 */
export const SessionRepairValueSchema = z.object({
  sessionId: z.string(),
  action: SessionRepairActionSchema,
  keptEvents: z.number(),
  droppedEvents: z.number(),
});
