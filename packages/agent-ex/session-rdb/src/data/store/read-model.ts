import type { Database } from "@morlay/zephyr-rdb";
import { and, E, eq, like, type Condition, type ExprOperand } from "@morlay/zephyr-rdb";
import type { EventRow, ReadModel, SegmentRow, SessionRow } from "../backend.ts";
import { events, sessionEvents, sessionSegments, sessions } from "../entities/index.ts";
import { logScopeCondition, logSegmentsOf } from "./inheritance.ts";

export type { ReadModel };

export function createReadModel(database: Database): ReadModel {
  const sessionsTable = sessions.table(database);
  const eventsTable = events.table(database);
  const links = sessionEvents.table(database);
  const segmentsTable = sessionSegments.table(database);

  const columns = {
    session: {
      id: sessionsTable.f_session_id,
      cwd: sessionsTable.f_cwd,
      createdAt: sessionsTable.f_created_at,
      parent: sessionsTable.f_parent_session,
      origin: sessionsTable.f_origin,
      archivedAt: sessionsTable.f_archived_at,
    },
    event: {
      seq: links.f_sequence,
      type: eventsTable.f_type,
      time: eventsTable.f_created_at,
      segment: links.f_segment_id,
      surface: links.f_surface_op,
    },
  };

  // 一个会话的日志由哪几段拼成（父段 + 自己的段；没有继承就一段）。**所有**按会话读事件的地方都从
  // 这一个条件进：继承会话的前缀不在自己的桥接行里，漏了它就是「子会话读出来少一段」。
  // 段 → 条件的翻译只有一个 home（`logScopeCondition`），派生统计也用同一份。
  // `fromSeq` 含、`toSeq` 不含（与 `handle.read` 同一口径）。
  const windowCondition = async (
    id: string,
    fromSeq?: number,
    toSeq?: number,
  ): Promise<Condition> =>
    logScopeCondition(
      await logSegmentsOf(database, id),
      { session: links.f_session_id, seq: links.f_sequence, deletedAt: links.f_deleted_at },
      {
        ...(fromSeq === undefined ? {} : { fromSeq }),
        ...(toSeq === undefined ? {} : { toSeq }),
      },
    );

  return {
    columns,

    async getSession(id) {
      for await (const row of sessionsTable.select().where(eq(sessionsTable.f_session_id, id))) {
        return sessionRowOf(row);
      }
      return undefined;
    },

    async getEventRows(id, fromSequence, toSequence) {
      const rows: EventRow[] = [];
      // 窗口：`fromSequence` 含、`toSequence` 不含（`handle.read` 的范围读靠它只反序列化那几行）。
      const condition = await windowCondition(id, fromSequence, toSequence);
      for await (const row of links
        .select({
          fEventId: links.f_event_id,
          fSequence: links.f_sequence,
          fType: eventsTable.f_type,
          fKind: eventsTable.f_kind,
          fRole: eventsTable.f_role,
          fName: eventsTable.f_name,
          fActionId: eventsTable.f_action_id,
          fCreatedAt: eventsTable.f_created_at,
          fData: eventsTable.f_data,
          fSurfaceOp: links.f_surface_op,
        })
        .join(events, eq(eventsTable.f_event_id, links.f_event_id))
        .where(condition)
        .orderBy("f_sequence")) {
        rows.push(eventRowOf(row));
      }
      return rows;
    },

    async getEventTypeAt(id, sequence) {
      for await (const row of links
        .select({ fType: eventsTable.f_type })
        .join(events, eq(eventsTable.f_event_id, links.f_event_id))
        .where(await windowCondition(id, sequence, sequence + 1))
        .limit(1)) {
        return row.fType;
      }
      return undefined;
    },

    async getEventTypesBefore(id, beforeSequence, limit) {
      const rows: Array<Pick<EventRow, "fSequence" | "fType">> = [];
      for await (const row of links
        .select({ fSequence: links.f_sequence, fType: eventsTable.f_type })
        .join(events, eq(eventsTable.f_event_id, links.f_event_id))
        .where(await windowCondition(id, undefined, beforeSequence))
        .orderBy("f_sequence", "desc")
        .limit(limit)) {
        rows.push({ fSequence: row.fSequence, fType: row.fType });
      }
      return rows;
    },

    async selectSessionRows(condition) {
      const rows: SessionRow[] = [];
      const query = sessionsTable.select();
      const scoped = condition === undefined ? query : query.where(condition);
      for await (const row of scoped) rows.push(sessionRowOf(row));
      return rows;
    },

    async selectEventRows(id, condition) {
      const rows: EventRow[] = [];
      for await (const row of links
        .select({
          fEventId: links.f_event_id,
          fSequence: links.f_sequence,
          fType: eventsTable.f_type,
          fKind: eventsTable.f_kind,
          fRole: eventsTable.f_role,
          fName: eventsTable.f_name,
          fActionId: eventsTable.f_action_id,
          fCreatedAt: eventsTable.f_created_at,
          fData: eventsTable.f_data,
          fSurfaceOp: links.f_surface_op,
        })
        .join(events, eq(eventsTable.f_event_id, links.f_event_id))
        .where(and(await windowCondition(id), condition ?? E.always()))
        .orderBy("f_sequence")) {
        rows.push(eventRowOf(row));
      }
      return rows;
    },

    async selectEventMetas(id, condition) {
      const rows: Array<{ seq: number; type: string; time: number; surfaceOp: string | null }> = [];
      for await (const row of links
        .select({
          fSequence: links.f_sequence,
          fType: eventsTable.f_type,
          fCreatedAt: eventsTable.f_created_at,
          fSurfaceOp: links.f_surface_op,
        })
        .join(events, eq(eventsTable.f_event_id, links.f_event_id))
        .where(and(await windowCondition(id), condition ?? E.always()))
        .orderBy("f_sequence")) {
        rows.push({
          seq: row.fSequence,
          type: row.fType,
          time: Number(row.fCreatedAt),
          surfaceOp: row.fSurfaceOp ?? null,
        });
      }
      return rows;
    },

    async listSegments(id) {
      const rows: SegmentRow[] = [];
      for await (const row of segmentsTable
        .select({
          fSegmentId: segmentsTable.f_segment_id,
          fStartSeq: segmentsTable.f_start_seq,
          fEndSeq: segmentsTable.f_end_seq,
          fParentSegment: segmentsTable.f_parent_segment,
        })
        .where(eq(segmentsTable.f_session_id, id))
        .orderBy("f_segment_id")) {
        rows.push({
          fSegmentId: row.fSegmentId,
          fStartSeq: row.fStartSeq,
          fEndSeq: row.fEndSeq,
          fParentSegment: row.fParentSegment === null ? null : row.fParentSegment,
        });
      }
      return rows;
    },

    async hasSurfaceReplace(id) {
      // replace 的桥接列是 {"op":"replace",…} 的 JSON；append 是字符串 "append"。
      for await (const row of links
        .select({ fSequence: links.f_sequence })
        .where(and(await windowCondition(id), like(links.f_surface_op, '%"op":"replace"%')))
        .limit(1)) {
        void row;
        return true;
      }
      return false;
    },

    async listSessions() {
      const rows: SessionRow[] = [];
      for await (const row of sessionsTable.select()) rows.push(sessionRowOf(row));
      return rows;
    },

    // 要删的孤儿 subagent 会话：判据是「父已不存在」，**不是**「父不知道是谁」。
    //
    // 三条口径（真机上踩过 / 会踩）：
    // 1. **没有父（`f_parent_session` 为 `''`）不算孤儿**：空串是「没有父」，不是「父不存在」。
    //    这类**跳过**并计数（`skippedUnknownParent` 进报告）——否则任何一条不填父的写入路径都够让
    //    「下次整理删光这批」。
    // 2. **直接用原值建图**（不做任何 id 归一化）：写入侧保证 `f_parent_session` 存的是**能 join 的 id**
    //    （列是 `NOT NULL DEFAULT ''`），两边直接比就是对的；读取侧再「兼容形态」只会掩盖不一致。
    // 3. **级联同批**：A → B(subagent) → C(subagent) 时，父 B 被删后 C 也会成孤儿。若不把 C 并进这一批，
    //    用户看到的是「清了一次还剩一堆」（下一轮才轮到 C）。所以在**内存里的父图**上算传递闭包一次，
    //    不是靠循环重跑整理。
    async listOrphanSubagentSessions() {
      const rows: { id: string; parent: string | null; origin: string | null }[] = [];
      for await (const row of sessionsTable.select({
        id: sessionsTable.f_session_id,
        parent: sessionsTable.f_parent_session,
        origin: sessionsTable.f_origin,
      })) {
        rows.push({ id: row.id, parent: row.parent ?? null, origin: row.origin });
      }
      // **父还可读的判据是「父的桥接行还在」**，不是「父的会话行还在」。
      // v4 的删除只删会话行、桥接行与事件行一条都不删——父会话被删之后，子代理会话的前缀仍然读得出来
      // （它借的就是父的桥接行）。按会话行判会误清理：真机副本上 92 个「父会话行缺失」的 subagent 里，
      // 59 个的父桥接行完好。
      const linked = new Set<string>();
      for await (const row of links
        .select({ id: links.f_session_id })
        .groupBy(links.f_session_id)) {
        linked.add(row.id);
      }

      const deletable = new Set<string>();
      let skippedUnknownParent = 0;
      const candidates: { id: string; parent: string }[] = [];
      for (const row of rows) {
        if (row.origin !== "subagent") continue;
        const parent = row.parent === null ? "" : row.parent;
        if (parent === "") {
          skippedUnknownParent += 1;
          continue;
        }
        candidates.push({ id: row.id, parent });
      }
      // 传递闭包：父的桥接行没了、或者父自己也在待删集合里 → 这个也算这一批。
      // 一轮固定点（最多 N 层，N = 候选数），不重查库、不重跑整理。
      for (let round = 0; round < candidates.length + 1; round += 1) {
        let changed = false;
        for (const candidate of candidates) {
          if (deletable.has(candidate.id)) continue;
          if (linked.has(candidate.parent) && !deletable.has(candidate.parent)) continue;
          deletable.add(candidate.id);
          changed = true;
        }
        if (!changed) break;
      }
      return { ids: [...deletable], skippedUnknownParent };
    },
  };
}

/** `f_last_event_at` 的「只增不减」（两方言同一份表达式，值走绑定）。 */
export function lastEventAtExpr(value: number): ExprOperand<number> {
  return E.maxOf(E.column("f_last_event_at"), value);
}

/** header 的「变了才写」条件：逐列 `IS DISTINCT FROM` 的 OR（值全部走绑定参数）。 */
export function headerChangedCondition(
  header: Readonly<Record<string, string | number | null>>,
): Condition {
  return E.or(
    ...Object.entries(header).map(([name, value]) =>
      E.isDistinctFrom(E.column(name, "t_sessions"), value),
    ),
  );
}

/**
 * 事件行的数值列统一收回 number：`f_created_at` 在表定义里是 `bigint`（rdbkit 读回 BigInt），
 * 事件坐标与毫秒时间都在安全整数范围内。
 */
function eventRowOf(row: {
  fEventId: string;
  fSequence: number | bigint;
  fType: string;
  fKind: string;
  fRole: string;
  fName: string;
  fActionId: string;
  fCreatedAt: number | bigint;
  fData: string;
  fSurfaceOp: string | null;
}): EventRow {
  return {
    fEventId: row.fEventId,
    fSequence: Number(row.fSequence),
    fType: row.fType,
    fKind: row.fKind,
    fRole: row.fRole,
    fName: row.fName,
    fActionId: row.fActionId,
    fCreatedAt: Number(row.fCreatedAt),
    fData: row.fData,
    fSurfaceOp: row.fSurfaceOp,
  };
}

// 可空文本列：SQLite 给 `string | null`，别的形状（不该出现）一律当没有。
function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** 列名原样 → 会话行的 camelCase（列名由表定义固定，这里是唯一一处映射）。 */
export function sessionRowOf(row: Record<string, unknown>): SessionRow {
  return {
    fSessionId: String(row["f_session_id"]),
    fHeadEventId: String(row["f_head_event_id"]),
    fHeadSequence: Number(row["f_head_sequence"]),
    fVersion: Number(row["f_version"]),
    fCreatedAt: Number(row["f_created_at"]),
    fCwd: textOrNull(row["f_cwd"]),
    // 空串 = 没有父：列是 `NOT NULL DEFAULT ''`，老库里的 NULL 由迁移折成空串。
    fParentSession: typeof row["f_parent_session"] === "string" ? row["f_parent_session"] : "",
    fSeedLength: row["f_seed_length"] === null ? null : Number(row["f_seed_length"]),
    fOrigin: textOrNull(row["f_origin"]),
    fDelegationDepth: row["f_delegation_depth"] === null ? null : Number(row["f_delegation_depth"]),
    fAgentPreset: textOrNull(row["f_agent_preset"]),
    fIncarnation: String(row["f_incarnation"]),
    fRevision: Number(row["f_revision"]),
    fArchivedAt: row["f_archived_at"] === null ? null : Number(row["f_archived_at"]),
    fPinnedSeq: row["f_pinned_seq"] === null ? null : Number(row["f_pinned_seq"]),
    fLastEventAt: row["f_last_event_at"] === null ? null : Number(row["f_last_event_at"]),
  };
}
