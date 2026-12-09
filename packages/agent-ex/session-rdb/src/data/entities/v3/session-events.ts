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
  },
  uniques: {
    uq_session_events_session_sequence: { columns: ["f_session_id", "f_sequence"] },
  },

  indexes: {
    idx_session_events_event_id: { columns: ["f_event_id"] },
    // 按段读：一次压缩一段，段内按 seq 升序（窗口读与导出都走它）。
    idx_session_events_segment: { columns: ["f_session_id", "f_segment_id", "f_sequence"] },
  },
});
