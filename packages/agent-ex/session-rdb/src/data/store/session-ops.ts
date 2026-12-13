import {
  count,
  E,
  sum,
  type ColumnRef,
  type Database,
  type ExprOperand,
  type Fragment,
} from "@morlay/zephyr-rdb";
import type { SessionRow } from "../backend.ts";
import { localDayKey } from "../usage.ts";
import {
  pageWindow,
  sessionRowsCondition,
  sessionRowsSearchCondition,
  sessionRowsSearchStages,
  type SessionRowsColumns,
  type SessionRowsFilterArgs,
  type SessionRowsSearchStage,
} from "./rows-query.ts";
import {
  eventUsage,
  events,
  sessionCounts,
  sessionEvents,
  sessions,
  sessionUsage,
} from "../entities/index.ts";

/**
 * 会话读的小操作：经 `Database` 句柄调用——或为打开后的 base 实例，或为事务内的 scoped 实例，
 * 执行面由调用方决定，这里不持有连接（与 Go 的 `session.T` 一致）。
 */

/** 会话行的 head 指针（不存在时 fail loud）。 */
export async function readHead(
  rdb: Database,
  id: string,
): Promise<Pick<SessionRow, "fHeadEventId" | "fHeadSequence">> {
  const table = sessions.table(rdb);
  for await (const row of table
    .select({ fHeadEventId: table.f_head_event_id, fHeadSequence: table.f_head_sequence })
    .where(E.eq(table.f_session_id, id))) {
    return row;
  }
  throw new Error(`session "${id}" has no materialized row`);
}

/** 会话行的 seed 长度（不存在时 fail loud）。 */
export async function readSeedLength(rdb: Database, id: string): Promise<number | null> {
  const table = sessions.table(rdb);
  for await (const row of table
    .select({ fSeedLength: table.f_seed_length })
    .where(E.eq(table.f_session_id, id))) {
    return row.fSeedLength;
  }
  throw new Error(`session "${id}" has no materialized row`);
}

/** 指定序号上的桥接行（rewind 的边界探测）。 */
export async function readPrevBridge(
  rdb: Database,
  id: string,
  sequence: number,
): Promise<{ fEventId: string; fSequence: number } | undefined> {
  const links = sessionEvents.table(rdb);
  for await (const row of links
    .select({ fEventId: links.f_event_id, fSequence: links.f_sequence })
    // 软删行不算这个 seq 上的那一行（rewind 后 head 复位会指到墓碑上）。
    .where(
      E.and(
        E.eq(links.f_session_id, id),
        E.eq(links.f_sequence, sequence),
        E.eq(links.f_deleted_at, 0),
      ),
    )
    .limit(1)) {
    return row;
  }
  return undefined;
}

/**
 * 最新一条 `session/title` 事件（`refreshTitle` 与查询行的标题快照用）。
 *
 * 带上 `f_created_at`：查询行要用这条事件折出与整段日志等价的标题快照（`updatedAt` 就是事件的 time）。
 * 接受调用方的 `rdb` 而不是自带连接：写路径在事务里刷新标题，必须读这次事务的执行面。
 */
export async function readLatestTitleEvent(
  rdb: Database,
  id: string,
): Promise<{ fSequence: number; fCreatedAt: number; fData: string } | undefined> {
  const links = sessionEvents.table(rdb);
  const eventsTable = events.table(rdb);
  for await (const row of links
    .select({
      fSequence: links.f_sequence,
      fCreatedAt: eventsTable.f_created_at,
      fData: eventsTable.f_data,
    })
    .join(events, E.eq(eventsTable.f_event_id, links.f_event_id))
    // 只认活行：撤回之后「未来那条」标题不该还在。
    .where(
      E.and(
        E.eq(links.f_session_id, id),
        E.eq(links.f_deleted_at, 0),
        E.eq(eventsTable.f_type, "session/title"),
      ),
    )
    .orderBy("f_sequence", "desc")
    .limit(1)) {
    // `f_created_at` 的列类型是 bigint：与读面同一口径收回 number（毫秒时间都在安全整数范围内）。
    return { fSequence: row.fSequence, fCreatedAt: Number(row.fCreatedAt), fData: row.fData };
  }
  return undefined;
}

/** 分批删的大小（与 `refreshEventUsageFlags` 的默认值同一口径：远低于 SQLite 的绑定变量上限）。 */
const ORPHAN_CHUNK_SIZE = 400;

// LIMIT 只限制外层结果。按事件 id 反查，避免大表 NOT IN 反复扫描内表；软删桥接行也仍是引用。
function withoutBridge(rdb: Database, eventId: ColumnRef): Fragment {
  const links = sessionEvents.table(rdb);
  return E.not(
    E.exists(
      links.select({ id: links.f_event_id }).where(E.eq(links.f_event_id, eventId)).toFragment(),
    ),
  );
}

// 仅在删过事件后调用：除了本批，还要清掉原本就没有对应事件的用量。
async function deleteOrphanUsage(rdb: Database): Promise<void> {
  const usage = eventUsage.table(rdb);
  const table = events.table(rdb);
  const ids = { id: table.f_event_id };
  // SQLite 的 TEXT PRIMARY KEY 允许 NULL。按原 NOT IN 语义，只有事件表为空时才删 NULL。
  const empty = E.not(E.exists(table.select(ids).toFragment()));
  await usage.delete(
    E.and(
      E.not(
        E.exists(table.select(ids).where(E.eq(table.f_event_id, usage.f_event_id)).toFragment()),
      ),
      E.or(E.isNotNull(usage.f_event_id), empty),
    ),
  );
}

/**
 * 回收孤儿事件行的一**批**：按 `t_events.f_id` 升序取前 `batchSize` 条「没有任何桥接行」的事件删掉
 * （用量行跟着走）。
 *
 * 为什么按 `f_id` 游标：它是自增主键，天然单调、能直接当键值；不用 `OFFSET`（删过一批之后 OFFSET 会跳行）。
 * 幂等：判据是「没有桥接行」，删过的行不会再出现。
 * @param rdb - 事务作用域的执行面（一批一个事务）。
 * @param options - `after`：上一批处理到的 `f_id`；`batchSize`：这一批最多几条事件。
 * @returns 这一批删掉的事件行数、游标（没有下一批时 `undefined`）与是否还有下一批。
 */
export async function collectOrphansBatch(
  rdb: Database,
  options: { readonly after?: number; readonly batchSize: number },
): Promise<{ readonly removed: number; readonly cursor: number | undefined }> {
  const eventsTable = events.table(rdb);
  const orphans = eventsTable
    .select({ id: eventsTable.f_event_id, at: eventsTable.f_id })
    .where(
      E.and(
        withoutBridge(rdb, eventsTable.f_event_id),
        options.after === undefined ? E.always() : E.gt(eventsTable.f_id, options.after),
      ),
    )
    .orderBy(eventsTable.f_id)
    .limit(options.batchSize)
    .toFragment();
  const rows: Array<{ id: string; at: number }> = [];
  for await (const row of rdb.iterate<{ id: string; at: number | bigint }>(orphans)) {
    rows.push({ id: row.id, at: Number(row.at) });
  }
  if (rows.length === 0) return { removed: 0, cursor: undefined };
  await eventsTable.delete(
    E.inList(
      eventsTable.f_event_id,
      rows.map((row) => row.id),
    ),
  );
  await deleteOrphanUsage(rdb);
  return { removed: rows.length, cursor: rows[rows.length - 1]!.at };
}

/**
 * 回收没有任何桥接行的事件行（以及跟着走的用量行），返回回收的事件行数。
 * @param rdb - 库。
 * @param chunkSize - 每次删除的批大小（判据可以给小值验证分批）。
 * @returns 回收的事件行数。
 */
export async function collectOrphans(
  rdb: Database,
  chunkSize = ORPHAN_CHUNK_SIZE,
): Promise<number> {
  const eventsTable = events.table(rdb);
  const orphans: string[] = [];
  for await (const row of eventsTable
    .select({ id: eventsTable.f_event_id })
    .where(withoutBridge(rdb, eventsTable.f_event_id))) {
    orphans.push(row.id);
  }
  if (orphans.length === 0) return 0;
  // 分批删：`IN (...)` 的绑定变量个数就是孤儿行数，SQLite 的上限（32766，旧版 999）比它小得多——
  // 一次删会报 `too many SQL variables`。批大小与 `refreshEventUsageFlags` 同一口径。
  for (let at = 0; at < orphans.length; at += chunkSize) {
    await eventsTable.delete(E.inList(eventsTable.f_event_id, orphans.slice(at, at + chunkSize)));
  }
  await deleteOrphanUsage(rdb);
  return orphans.length;
}

/**
 * 重算用量行的两个归属标记（`f_referenced` / `f_subagent`）。
 *
 * 表达式是方言相关的（SQLite 直接用 `EXISTS`，PG 要 `::int`），由调用方给；分批是为了绑定参数上限。
 */
export async function refreshEventUsageFlags(
  rdb: Database,
  eventIds: readonly string[],
  flags: { referenced: ExprOperand; subagent: ExprOperand },
  chunkSize = 400,
): Promise<void> {
  const usage = eventUsage.table(rdb);
  for (let at = 0; at < eventIds.length; at += chunkSize) {
    const chunk = eventIds.slice(at, at + chunkSize);
    await usage.update(
      { f_referenced: flags.referenced, f_subagent: flags.subagent },
      E.inList(usage.f_event_id, chunk),
    );
  }
}

/** 删掉一个会话的两张统计行（重建与删除路径共用）。 */
export async function deleteSessionStats(rdb: Database, id: string): Promise<void> {
  const usage = sessionUsage.table(rdb);
  await usage.delete(E.eq(usage.f_session_id, id));
  const counts = sessionCounts.table(rdb);
  await counts.delete(E.eq(counts.f_session_id, id));
}

/**
 * 按事件行重算一个会话的两张统计表。
 *
 * 查询源由调用方按表句柄构造（本地日、JSON 提取都是 rdbkit 的表达式）；插入列来自表定义。
 */
export async function rebuildSessionStats(
  rdb: Database,
  id: string,
  selectSql: { usage: Fragment; counts: Fragment },
): Promise<void> {
  await deleteSessionStats(rdb, id);
  await rdb
    .table(sessionUsage)
    .insertFromSelect(
      [
        "f_session_id",
        "f_day",
        "f_provider",
        "f_model",
        "f_input_tokens",
        "f_output_tokens",
        "f_cache_read_tokens",
        "f_reasoning_tokens",
        "f_total_tokens",
      ],
      selectSql.usage,
    );
  await rdb
    .table(sessionCounts)
    .insertFromSelect(
      ["f_session_id", "f_day", "f_turns", "f_steps", "f_user_inputs", "f_tool_calls"],
      selectSql.counts,
    );
}

/** 用量总览的第一段：按「本地日 × 模型 × 是否子代理」聚合 token（只算被引用的用量行）。 */
export async function usageBuckets(
  rdb: Database,
  sinceMs?: number,
): Promise<
  Array<{
    day: string;
    provider: string | null;
    model: string | null;
    subagent: number;
    input_tokens: number | bigint;
    output_tokens: number | bigint;
    cache_read_tokens: number | bigint;
    reasoning_tokens: number | bigint;
    total_tokens: number | bigint;
  }>
> {
  const usage = eventUsage.table(rdb);
  const rows = [];
  for await (const row of usage
    .select({
      day: usage.f_day,
      provider: usage.f_provider,
      model: usage.f_model,
      subagent: usage.f_subagent,
      input_tokens: sum("f_input_tokens"),
      output_tokens: sum("f_output_tokens"),
      cache_read_tokens: sum("f_cache_read_tokens"),
      reasoning_tokens: sum("f_reasoning_tokens"),
      total_tokens: sum("f_total_tokens"),
    })
    .where(
      sinceMs === undefined
        ? E.eq(usage.f_referenced, 1)
        : E.and(E.eq(usage.f_referenced, 1), E.gte(usage.f_created_at, sinceMs)),
    )
    .groupBy("f_day", "f_provider", "f_model", "f_subagent")) {
    rows.push(row);
  }
  return rows;
}

/** 用量总览的第二段：按「是否子代理」聚合 token（人类 / 子代理两个口径）。 */
export async function usageTokenScope(
  rdb: Database,
  sinceMs?: number,
): Promise<
  Array<{
    subagent: number;
    input_tokens: number | bigint;
    output_tokens: number | bigint;
    cache_read_tokens: number | bigint;
    reasoning_tokens: number | bigint;
    total_tokens: number | bigint;
  }>
> {
  const usage = eventUsage.table(rdb);
  const rows = [];
  for await (const row of usage
    .select({
      subagent: usage.f_subagent,
      input_tokens: sum("f_input_tokens"),
      output_tokens: sum("f_output_tokens"),
      cache_read_tokens: sum("f_cache_read_tokens"),
      reasoning_tokens: sum("f_reasoning_tokens"),
      total_tokens: sum("f_total_tokens"),
    })
    .where(
      sinceMs === undefined
        ? E.eq(usage.f_referenced, 1)
        : E.and(E.eq(usage.f_referenced, 1), E.gte(usage.f_created_at, sinceMs)),
    )
    .groupBy("f_subagent")) {
    rows.push(row);
  }
  return rows;
}

/** 用量总览的第四段：按会话聚合 token（带上标题 / 是否子代理 / 是否归档）。 */
export async function usageSessionTokens(
  rdb: Database,
  sinceMs?: number,
): Promise<Array<Record<string, unknown>>> {
  const usage = sessionUsage.table(rdb);
  const sessionsTable = sessions.table(rdb);
  const rows = [];
  for await (const row of usage
    .select({
      session_id: usage.f_session_id,
      title: sessionsTable.f_title,
      subagent: E.toInt(E.eq(sessionsTable.f_origin, "subagent")),
      archived: E.toInt(E.isNotNull(sessionsTable.f_archived_at)),
      input_tokens: sum("f_input_tokens"),
      output_tokens: sum("f_output_tokens"),
      cache_read_tokens: sum("f_cache_read_tokens"),
      reasoning_tokens: sum("f_reasoning_tokens"),
      total_tokens: sum("f_total_tokens"),
    })
    .join(sessions, E.eq(usage.f_session_id, sessionsTable.f_session_id))
    .where(sinceMs === undefined ? E.always() : E.gte(usage.f_day, localDayKey(sinceMs)))
    .groupBy(
      usage.f_session_id,
      sessionsTable.f_title,
      sessionsTable.f_origin,
      sessionsTable.f_archived_at,
    )) {
    rows.push(row);
  }
  return rows;
}

/** 用量总览的第五段：按会话聚合活动计数。 */
export async function usageSessionCounts(
  rdb: Database,
  sinceMs?: number,
): Promise<Array<Record<string, unknown>>> {
  const counts = sessionCounts.table(rdb);
  const rows = [];
  for await (const row of counts
    .select({
      session_id: counts.f_session_id,
      turns: sum("f_turns"),
      steps: sum("f_steps"),
      user_inputs: sum("f_user_inputs"),
      tool_calls: sum("f_tool_calls"),
    })
    .where(sinceMs === undefined ? E.always() : E.gte(counts.f_day, localDayKey(sinceMs)))
    .groupBy("f_session_id")) {
    rows.push(row);
  }
  return rows;
}

/** 用量总览的第三段：按「是否子代理」聚合活动计数（只算有用量行的会话）。 */
export async function usageActivityScope(
  rdb: Database,
  sinceMs?: number,
): Promise<Array<Record<string, unknown>>> {
  const counts = sessionCounts.table(rdb);
  const sessionsTable = sessions.table(rdb);
  const usageSessions = sessionUsage.table(rdb);
  const subagentExpr = E.toInt(E.eq(sessionsTable.f_origin, "subagent"));
  const rows = [];
  for await (const row of counts
    .select({
      subagent: subagentExpr,
      turns: sum("f_turns"),
      steps: sum("f_steps"),
      user_inputs: sum("f_user_inputs"),
      tool_calls: sum("f_tool_calls"),
    })
    .join(sessions, E.eq(counts.f_session_id, sessionsTable.f_session_id))
    .where(
      E.and(
        E.exists(
          usageSessions
            .select({ one: usageSessions.f_session_id })
            .where(E.eq(usageSessions.f_session_id, counts.f_session_id))
            .toFragment(),
        ),
        sinceMs === undefined ? E.always() : E.gte(counts.f_day, localDayKey(sinceMs)),
      ),
    )
    // 按列分组而不是按 `CASE` 表达式：PostgreSQL 的 GROUP BY 匹配按语法树，参数化的表达式
    // 在 SELECT 与 GROUP BY 里是两个不同的 Param 节点，会被判成「不在 GROUP BY 里」。
    .groupBy(sessionsTable.f_origin)) {
    rows.push(row);
  }
  return rows;
}

/** 会话列表的过滤条件（搜索词 + workspace 标题命中的会话 + 结构化过滤 + 分页）。 */
export interface SessionListRowsArgs extends SessionRowsFilterArgs {
  needle: string;
  titleMatches: readonly string[];
  limit: number;
  offset: number;
}

/** 会话列表的一页：命中数 + 实际走的搜索段（端点与页面据此标注两段式）。 */
export interface SessionListRowsResult {
  items: Array<Record<string, unknown>>;
  total: number;
  searchStage: SessionRowsSearchStage;
}

/**
 * 会话列表：分页返回会话行（含 workspace 标题由调用方补），并给出总数。
 *
 * 搜索是两段式：先标题前缀（比 `lower(f_title)`：SQLite 用范围比较、PG 用 `LIKE 'x%'`），这一段没有命中
 * 才退全文（`LIKE %x%`，接受扫描）；两段都折过大小写，因此都用不上原列索引 `idx_sessions_title`
 *（已接受的债，见 `admin/rows-query.ts` 的说明）。workspace 标题命中的会话 id 两段都算命中。排序用
 * 物化列 `f_last_event_at`（没有事件的会话回落 createdAt）。
 */
export async function listSessionRows(
  rdb: Database,
  args: SessionListRowsArgs,
): Promise<SessionListRowsResult> {
  const table = sessions.table(rdb);
  const columns: SessionRowsColumns = {
    title: table.f_title,
    origin: table.f_origin,
    archivedAt: table.f_archived_at,
    lastEventAt: table.f_last_event_at,
    createdAt: table.f_created_at,
  };
  const window = pageWindow(args);
  const filters = sessionRowsCondition(columns, args);
  const titleHit =
    args.titleMatches.length === 0 ? [] : [E.inList(table.f_session_id, args.titleMatches)];

  const pageOf = async (stage?: SessionRowsSearchStage) => {
    const search =
      stage === undefined ? undefined : sessionRowsSearchCondition(columns, args.needle, stage);
    const where = E.and(
      filters ?? E.always(),
      stage === undefined ? E.always() : E.or(search ?? E.always(), ...titleHit),
    );
    const items: Array<Record<string, unknown>> = [];
    for await (const row of table
      .select({
        session_id: table.f_session_id,
        title: table.f_title,
        origin: table.f_origin,
        cwd: table.f_cwd,
        created_at: table.f_created_at,
        archived: E.toInt(E.isNotNull(table.f_archived_at)),
        updated_at: E.coalesce(table.f_last_event_at, table.f_created_at),
      })
      .where(where)
      .orderBy(E.column("updated_at"), "desc")
      .orderBy(table.f_session_id)
      .limit(window.limit)
      .offset(window.offset)) {
      items.push(row);
    }
    let total = 0;
    for await (const row of table.select({ n: count() }).where(where)) total = Number(row.n);
    return { items, total };
  };

  const stages = sessionRowsSearchStages(args.needle);
  const attempts: Array<SessionRowsSearchStage | undefined> =
    stages.length === 0 ? [undefined] : [...stages];
  for (const stage of attempts) {
    const page = await pageOf(stage);
    if (page.total > 0) return { ...page, searchStage: stage ?? "none" };
  }
  return { items: [], total: 0, searchStage: stages.at(-1) ?? "none" };
}
