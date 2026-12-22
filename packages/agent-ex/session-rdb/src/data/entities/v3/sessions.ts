import { defineTable } from "@morlay/zephyr-rdb";

export const sessions = defineTable({
  name: "t_sessions",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    f_session_id: { type: "text", notNull: true, unique: true },
    f_head_event_id: { type: "text", notNull: true, default: "" },
    f_head_sequence: { type: "integer", notNull: true, default: -1 },
    f_version: { type: "integer", notNull: true },
    f_created_at: { type: "bigint", notNull: true },
    f_cwd: { type: "text" },
    // 父会话：**NOT NULL DEFAULT ''**（空串 = 没有父）。可空会让「没有父」与「不知道父」两件事撞在 NULL 上，
    // 孤儿判据只能靠猜；空串让「有父」永远是一个能 join 的真 id。
    f_parent_session: { type: "text", notNull: true, default: "" },
    f_seed_length: { type: "integer" },
    f_origin: { type: "text" },
    f_delegation_depth: { type: "integer" },
    f_agent_preset: { type: "text" },
    f_incarnation: { type: "text", notNull: true },
    f_revision: { type: "integer", notNull: true },

    f_archived_at: { type: "bigint" },

    // 软删标记（`0` = 活着，非 `0` = 被就地截断连带修剪掉的会话）。与 `f_archived_at` 是两件事：
    // 归档是用户「收起来」（取消归档就回来）；软删是「这条分支的日志已经被 rewind 砍掉」，
    // 要恢复得连同被砍的行一起还回来。`0` 哨兵与 `t_session_events.f_deleted_at` 同源，
    // 列表、读路径与巡检才能共用一处过滤条件；不用 NULL 是因为 UNIQUE 与比较里 NULL 的语义会漂。
    f_deleted_at: { type: "bigint", notNull: true, default: 0 },

    f_pinned_seq: { type: "integer" },

    f_last_event_at: { type: "bigint" },

    f_title: { type: "text" },

    // 搜索键：标题的归一形态（写时 `toLowerCase()`，`#refreshTitle` 与回填同一口径）。大小写不敏感是产品
    // 口径，归一发生在写入而不是查询：查询期 `lower(f_title)` 在两方言里对不上同一份 SQL（PG 默认 collation
    // 下范围比较不保证前缀成区间，只能用 LIKE；SQLite 上用 LIKE 又走不了索引）。`code-point` 让 PG 用
    // `COLLATE \"C\"` 与 SQLite 的 BINARY 对齐，前缀范围比较两方言同一份 SQL、都走索引。
    f_title_lower: { type: "text", collate: "code-point" },

    f_title_seq: { type: "integer" },
  },

  // 四条索引对应四条读法：标题前缀搜索、默认按最近活动排序、归档过滤，以及「这个会话的子会话」
  // （`list-children` 与孤儿判据都按纯 parent 查）——parent 那条只做单列：复合索引的前缀是 origin，
  // 纯 parent 查询用不上它。标题那条建在写时归一的 `f_title_lower` 上：前缀段的范围条件比的就是它，
  // 两方言同一份 SQL（`code-point` collation 下前缀是连续区间）。
  indexes: {
    idx_sessions_title: { columns: ["f_title_lower"] },
    idx_sessions_last_event_at: { columns: ["f_last_event_at"] },
    idx_sessions_archived_at: { columns: ["f_archived_at"] },
    idx_sessions_parent_session: { columns: ["f_parent_session"] },
  },
});
