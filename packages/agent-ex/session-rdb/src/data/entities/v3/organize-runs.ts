import { defineTable } from "@morlay/zephyr-rdb";

// 整理的**持久回执**：每批一行，事后能核对「这一轮做了什么、停在哪」。
//
// 与内存里的作业表（`organizeStatus`）分工不同，别合并：那张表是**实时进度**（页面每秒轮询，进程重启即失），
// 这一张是**事后可核对**的那一份（哪一批、多少行、停在哪、有没有报错）。
//
// 为什么按批而不是按步：断点续跑的依据是「上一批处理到哪个键」，一步一行记不下这件事。
export const organizeRuns = defineTable({
  name: "t_organize_runs",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    // 一轮整理的身份（`organize` 的 jobId；没有作业身份时是 `manual-<ts>`）。
    f_run_id: { type: "text", notNull: true },
    // 步骤名（`prune` / `events` / `attachments` / `stats` …）：与 `organizeStatus` 的 stage 同一套词。
    f_stage: { type: "text", notNull: true },
    // 这一批处理到的**键值**（不是偏移量）：下一批从它之后取。
    f_cursor: { type: "text" },
    // 这一批处理了多少行（判据里用它确认「每批不超过 N」）。
    f_batch_rows: { type: "integer", notNull: true, default: 0 },
    // 到这一批为止的累计计数（`{orphans: n}` 这类，按步不同）。
    f_counts_json: { type: "text" },
    f_started_at: { type: "bigint", notNull: true },
    // 这一批跑完了才写；null = 没跑完（失败 / 取消）。
    f_finished_at: { type: "bigint" },
    // 失败 / 取消的时刻与原因（跑完的那批是 null）。
    f_stopped_at: { type: "bigint" },
    f_error: { type: "text" },
  },

  indexes: {
    // 续跑：按 (轮次, 步骤) 取最后一批。
    idx_organize_runs_run_stage: { columns: ["f_run_id", "f_stage"] },
    // 保留策略按开始时间裁旧行。
    idx_organize_runs_started_at: { columns: ["f_started_at"] },
  },
});
