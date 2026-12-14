// 派生统计的写入与重建：按会话重算、引用标记刷新、整库清空重建。
//
// 两张会话汇总表（`t_session_usage` / `t_session_counts`）**只由 `rebuildSessionStats(id)` 写**：
// 口径是「本会话视图（含继承前缀）」，与读路径同一份段条件（`logScopeCondition`）。写入时不再顺手累加——
// 累加看不出前缀（子会话的前缀不在自己的桥接行里），两种口径并存就会漂。
// 失败只 warn（统计可丢、可重建）；重建走「删了再回填」这条与打开时自愈相同的路径。
import { E, count, sum, type Database, type OperandInput } from "@morlay/zephyr-rdb";

import {
  eventUsage,
  events,
  sessionCounts,
  sessionEvents,
  sessions,
  sessionUsage,
} from "../entities/index.ts";
import {
  deleteSessionStats as deleteSessionStatsRows,
  rebuildSessionStats as rebuildSessionStatsRows,
  refreshEventUsageFlags as refreshEventUsageFlagsRows,
} from "./session-ops.ts";
import { logScopeCondition, logSegmentsOf } from "./inheritance.ts";
import { COUNTED_EVENT_TYPES } from "../usage.ts";
import { backfillUsageTables, type BackfillBatch } from "./stats-backfill.ts";

export async function deleteSessionStats(database: Database, id: string): Promise<void> {
  await deleteSessionStatsRows(database, id);
}

export async function rebuildSessionStats(database: Database, id: string): Promise<void> {
  const links = sessionEvents.table(database);
  const eventsTable = events.table(database);
  const usageTable = eventUsage.table(database);
  // 口径 = 本会话视图（含继承前缀）：段条件与读路径同一份翻译。
  const scope = logScopeCondition(await logSegmentsOf(database, id), {
    session: links.f_session_id,
    seq: links.f_sequence,
    deletedAt: links.f_deleted_at,
  });

  // 归属列写**这个会话**（常量绑定）：前缀那些行的 `f_session_id` 是父会话的，照抄会把账记到父头上。
  const owner = E.expr("?", [id]);

  // 用量：本会话视图的桥接行 × 用量行，按 (本地日, provider, model) 聚合。
  const usage = links
    .select({
      f_session_id: owner,
      f_day: usageTable.f_day,
      f_provider: E.coalesce(usageTable.f_provider, ""),
      f_model: E.coalesce(usageTable.f_model, ""),
      f_input_tokens: sum("f_input_tokens", "t_event_usage"),
      f_output_tokens: sum("f_output_tokens", "t_event_usage"),
      f_cache_read_tokens: sum("f_cache_read_tokens", "t_event_usage"),
      f_reasoning_tokens: sum("f_reasoning_tokens", "t_event_usage"),
      f_total_tokens: sum("f_total_tokens", "t_event_usage"),
    })
    .join(eventUsage, E.eq(usageTable.f_event_id, links.f_event_id))
    .where(scope)
    // 按列分组而不是按 `COALESCE` 表达式：PostgreSQL 的 GROUP BY 匹配按语法树，参数化的表达式
    // 在 SELECT 与 GROUP BY 里是两个不同的 Param 节点，会被判成「不在 GROUP BY 里」。
    // 归属列是常量（这个会话），不需要进 GROUP BY。
    .groupBy(usageTable.f_day, usageTable.f_provider, usageTable.f_model)
    .toFragment();

  // 活动计数：本会话视图的桥接行 × 事件行，按本地日聚合四项。
  const counts = links
    .select({
      f_session_id: owner,
      f_day: E.localDay(eventsTable.f_created_at),
      f_turns: E.countIf(E.eq(eventsTable.f_type, "turn/start")),
      f_steps: E.countIf(E.eq(eventsTable.f_type, "step/start")),
      f_user_inputs: E.countIf(E.eq(eventsTable.f_type, "user/message")),
      f_tool_calls: E.countIf(E.eq(eventsTable.f_type, "tool/call")),
    })
    .join(events, E.eq(eventsTable.f_event_id, links.f_event_id))
    .where(E.and(scope, E.inList(eventsTable.f_type, [...COUNTED_EVENT_TYPES])))
    .groupBy(E.localDay(eventsTable.f_created_at))
    .toFragment();

  await rebuildSessionStatsRows(database, id, { usage, counts });
}

export async function refreshEventUsageFlags(
  database: Database,
  eventIds: readonly string[],
): Promise<void> {
  const links = sessionEvents.table(database);
  const sessionsTable = sessions.table(database);
  // 相关子查询：外层是被更新的用量行的 `f_event_id`（`UPDATE` 的目标表没有别名，用表名限定）。
  const refersTo = (eventId: OperandInput) => E.eq(links.f_event_id, eventId);
  await refreshEventUsageFlagsRows(
    database,
    eventIds,
    {
      referenced: E.toInt(
        E.exists(
          links
            .select({ one: links.f_event_id })
            .where(refersTo(E.column("f_event_id", "t_event_usage")))
            .toFragment(),
        ),
      ),
      subagent: E.toInt(
        E.exists(
          links
            .select({ one: links.f_event_id })
            .join(sessions, E.eq(sessionsTable.f_session_id, links.f_session_id))
            .where(
              E.and(
                refersTo(E.column("f_event_id", "t_event_usage")),
                E.eq(sessionsTable.f_origin, "subagent"),
              ),
            )
            .toFragment(),
        ),
      ),
    },
    400,
  );
}

/**
 * 整理数据的一步：三张派生统计表**清空后全量重算**。
 *
 * 这三张表本来就是可销毁重建的派生数据（见 ADR-统计衍生表物化归属与汇总），所以重算走「删了再回填」
 * 这条与打开时自愈相同的路径，不逐会话补差。
 * @param database - 执行面。
 * @returns 重建涉及的会话数。
 */
/**
 * 统计重建的**一批**：按 `f_session_id` 升序取前 `batchSize` 个会话，逐个「删旧行 + 重算」（同一事务）。
 *
 * 为什么按会话而不是一条全局 SQL：全局清表 + 全量回填是**一个**长事务，中途断掉会留下一张半成品表，
 * 而且没有「从哪继续」的键。按会话分批之后，每批一个事务、游标是会话 id；重跑同一会话结果相同（幂等）。
 * `t_event_usage` 那一层（每条事件一行）由 `backfillUsageTables` 单独一次性补齐——它的键是事件而不是会话，
 * 分批不会更省。
 * @param database - 事务作用域的执行面（一批一个事务）。
 * @param options - `after`：上一批处理到的会话 id（不含）；`batchSize`：这一批最多几个会话。
 * @returns 这一批重算的会话数与游标（没有下一批时 `undefined`）。
 */
export async function rebuildStatsBatch(
  database: Database,
  options: { readonly after?: string; readonly batchSize: number },
): Promise<{ readonly rebuilt: number; readonly cursor: string | undefined }> {
  const table = sessions.table(database);
  const ids: string[] = [];
  for await (const row of table
    .select({ id: table.f_session_id })
    .where(options.after === undefined ? E.always() : E.gt(table.f_session_id, options.after))
    .orderBy(table.f_session_id)
    .limit(options.batchSize)) {
    ids.push(row.id);
  }
  if (ids.length === 0) return { rebuilt: 0, cursor: undefined };
  for (const id of ids) {
    await deleteSessionStats(database, id);
    await rebuildSessionStats(database, id);
  }
  return { rebuilt: ids.length, cursor: ids[ids.length - 1] };
}

/**
 * 清掉「会话已经不在」的统计行（分批重建之后仍可能留下已删会话的行）。
 * @param database - 执行面。
 * @returns 删掉的会话数（按会话计）。
 */
export async function dropOrphanStats(database: Database): Promise<number> {
  const table = sessions.table(database);
  let dropped = 0;
  for (const stats of [sessionUsage.table(database), sessionCounts.table(database)]) {
    const rows = await stats.delete(
      E.notInSubquery(stats.f_session_id, table.select({ id: table.f_session_id }).toFragment()),
      ["f_session_id"],
    );
    dropped += rows.length;
  }
  return dropped;
}

export async function rebuildAllStats(
  database: Database,
  options: {
    readonly batchSize?: number;
    readonly onBatch?: (batch: BackfillBatch) => Promise<void>;
    readonly sessions?: boolean;
  } = {},
): Promise<number> {
  await sessionUsage.table(database).delete();
  await sessionCounts.table(database).delete();
  await eventUsage.table(database).delete();
  await backfillUsageTables(database, options);
  let total = 0;
  for await (const row of sessions.table(database).select({ n: count() })) {
    total = Number(row.n);
  }
  return total;
}
