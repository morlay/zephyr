import { defineTable } from "@morlay/zephyr-rdb";

export const sessionEvents = defineTable({
  name: "t_session_events",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    // 引用完整性（会话删了要收桥接行、事件行何时成孤儿）由写路径与「数据整理」维护，库里不建外键。
    f_session_id: { type: "text", notNull: true },
    f_event_id: { type: "text", notNull: true },
    f_sequence: { type: "integer", notNull: true },
    f_surface_op: { type: "text" },
    // 这一行所属的压缩段（与 `f_surface_op` 同层）；null = 还没被任何一次压缩收进段（含当前的开尾）。
    f_segment_id: { type: "integer" },
    // 软删标记（0 = 活着，非 0 = rewind 截断掉的那一行）。**必须 NOT NULL + default 0**：
    // SQL 的 UNIQUE 里 NULL 互不相等，可空列会让「两条活行同 seq」也放行，三元约束就白加了。
    // **bigint**：PG 里 `integer` 是 32 位，`Date.now()` ≈ 1.8e12 直接溢出；同层时间列（`f_archived_at` /
    // `f_created_at`）也都是 bigint。SQLite 两者都是 INTEGER，本地看不出差别。
    f_deleted_at: { type: "bigint", notNull: true, default: 0 },
  },
  uniques: {
    // 三元：同一会话同一 seq 只允许**一条活行**；软删行（非 0）可以多条并存（多次截断的历史）。
    uq_session_events_session_sequence: {
      columns: ["f_session_id", "f_sequence", "f_deleted_at"],
    },
  },

  indexes: {
    idx_session_events_event_id: { columns: ["f_event_id"] },
    // 按段读：一次压缩一段，段内按 seq 升序（窗口读与导出都走它）。
    idx_session_events_segment: { columns: ["f_session_id", "f_segment_id", "f_sequence"] },
  },
});
