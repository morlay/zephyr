// 整理回执的读写（`t_organize_runs`）：每批一行、可续跑、可事后核对。
//
// 三条口径：
// 1. **每批一行**：断点续跑的依据是「上一批处理到哪个键」，一步一行记不下；
// 2. 失败 / 取消也写（`f_finished_at` 为 null、`f_stopped_at` 有值）：用户事后能查「这一轮做了什么、停在哪」；
// 3. 只留最近若干轮（`trimOrganizeRuns`）：这是几百行量级的小表，不是审计日志。
import { E, count, type Database } from "@morlay/zephyr-rdb";
import { organizeRuns } from "../entities/index.ts";

/** 一批回执要记的东西。 */
export interface OrganizeBatch {
  readonly runId: string;
  readonly stage: string;
  /** 这一批处理到的键值（下一批从它之后取）。 */
  readonly cursor: string | undefined;
  /** 这一批处理了多少行。 */
  readonly rows: number;
  /** 到这一批为止的累计计数（按步不同，落成 JSON）。 */
  readonly counts: Readonly<Record<string, number>>;
  readonly startedAt: number;
}

/**
 * 记一批**跑完了**的回执。
 * @param rdb - 执行面。
 * @param batch - 这一批的事实。
 */
export async function recordOrganizeBatch(rdb: Database, batch: OrganizeBatch): Promise<void> {
  await organizeRuns.table(rdb).insert({
    f_run_id: batch.runId,
    f_stage: batch.stage,
    f_cursor: batch.cursor ?? null,
    f_batch_rows: batch.rows,
    f_counts_json: JSON.stringify(batch.counts),
    f_started_at: batch.startedAt,
    f_finished_at: Date.now(),
  });
}

/**
 * 记一批**没跑完**（失败 / 取消）的回执：`f_finished_at` 留空、`f_stopped_at` 有值。
 * @param rdb - 执行面。
 * @param batch - 这一批的事实（`rows` 是已处理的部分）。
 * @param error - 失败原因（取消时是一句话）。
 */
export async function recordOrganizeStop(
  rdb: Database,
  batch: OrganizeBatch,
  error: string,
): Promise<void> {
  const now = Date.now();
  await organizeRuns.table(rdb).insert({
    f_run_id: batch.runId,
    f_stage: batch.stage,
    f_cursor: batch.cursor ?? null,
    f_batch_rows: batch.rows,
    f_counts_json: JSON.stringify(batch.counts),
    f_started_at: batch.startedAt,
    f_finished_at: null,
    f_stopped_at: now,
    f_error: error,
  });
}

/**
 * 这一轮某一步上一批处理到的键（断点续跑从这里开始）。
 *
 * 只认**跑完的**那批：失败那批的 cursor 指的是「没做完的位置」，从它续会跳掉一批。
 * @param rdb - 执行面。
 * @param runId - 这一轮的 id。
 * @param stage - 步骤名。
 * @returns 上一批的 cursor；没跑过 / 没有可续的 cursor 时 `undefined`。
 */
export async function resumeCursorOf(
  rdb: Database,
  runId: string,
  stage: string,
): Promise<string | undefined> {
  const table = organizeRuns.table(rdb);
  let cursor: string | undefined;
  for await (const row of table
    .select({ cursor: table.f_cursor })
    .where(
      E.and(
        E.eq(table.f_run_id, runId),
        E.eq(table.f_stage, stage),
        E.isNotNull(table.f_finished_at),
      ),
    )
    .orderBy("f_id", "desc")
    .limit(1)) {
    cursor = row.cursor ?? undefined;
  }
  return cursor;
}

/**
 * 这一轮某一步已经记了几批 / 共处理多少行（用例与运维核对用）。
 * @param rdb - 执行面。
 * @param runId - 这一轮的 id。
 * @param stage - 步骤名。
 * @returns `{ batches, rows }`。
 */
export async function organizeStageTotals(
  rdb: Database,
  runId: string,
  stage: string,
): Promise<{ readonly batches: number; readonly rows: number }> {
  const table = organizeRuns.table(rdb);
  let batches = 0;
  let rows = 0;
  // 逐行累加（几百行的小表，不值得为它拼一条方言相关的聚合）。
  for await (const row of table
    .select({ rows: table.f_batch_rows })
    .where(E.and(E.eq(table.f_run_id, runId), E.eq(table.f_stage, stage)))) {
    batches += 1;
    rows += row.rows;
  }
  return { batches, rows };
}

/** 保留策略：只留最近 `keepRuns` 轮（按开始时间），其余连行删掉。 */
export const ORGANIZE_RUNS_KEPT = 20;

/**
 * 裁掉旧的整理回执：只留最近 `keepRuns` 轮。
 * @param rdb - 执行面。
 * @param keepRuns - 留几轮（默认 {@link ORGANIZE_RUNS_KEPT}）。
 * @returns 删掉的行数。
 */
export async function trimOrganizeRuns(
  rdb: Database,
  keepRuns = ORGANIZE_RUNS_KEPT,
): Promise<number> {
  const table = organizeRuns.table(rdb);
  // 每轮的开始时间取它最早那一批（同一轮的行按写入顺序，`f_started_at` 也单调）。
  const starts = new Map<string, number>();
  for await (const row of table.select({ runId: table.f_run_id, startedAt: table.f_started_at })) {
    const at = Number(row.startedAt);
    const current = starts.get(row.runId);
    if (current === undefined || at < current) starts.set(row.runId, at);
  }
  const keep = new Set(
    [...starts.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, keepRuns)
      .map(([runId]) => runId),
  );
  const stale = [...starts.keys()].filter((runId) => !keep.has(runId));
  if (stale.length === 0) return 0;
  const removed = await table.delete(E.inList(table.f_run_id, stale), ["f_id"]);
  return removed.length;
}

/**
 * 回执行数（用例与运维看「回执有没有写」）。
 * @param rdb - 执行面。
 * @returns 行数。
 */
export async function countOrganizeRuns(rdb: Database): Promise<number> {
  let total = 0;
  for await (const row of organizeRuns.table(rdb).select({ n: count() })) total = Number(row.n);
  return total;
}
