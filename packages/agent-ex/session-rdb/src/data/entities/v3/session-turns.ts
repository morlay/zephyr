import { defineTable } from "@morlay/zephyr-rdb";

// 回合：用户真正操作的单位（fork / 重试的切点读它，不读事件表）。
//
// 一行 = 一个回合：`turn/start` 建行（open），`turn/end` 收行（closed）。行只描述区间，
// 事件仍只有 `t_events` 一份——回合表不存 payload。切点判据见
// `.agents/designs/20261209-会话日志、派生与继承.md` 的「设计与边界」1（fork）。
export const sessionTurns = defineTable({
  name: "t_session_turns",
  columns: {
    f_session_id: { type: "text", notNull: true },
    // 回合号来自 `turn/start` / `turn/end` 事件自己的 `data.turn`（会话内单调）。
    f_turn_no: { type: "integer", notNull: true },
    f_first_seq: { type: "integer", notNull: true },
    f_last_seq: { type: "integer", notNull: true },
    // open | closed：闭合的回合才能当切点。
    f_status: { type: "text", notNull: true },
  },

  uniques: { uq_session_turns_turn: { columns: ["f_session_id", "f_turn_no"] } },

  indexes: {
    // 切点查询：`max(f_last_seq) WHERE f_session_id = ? AND f_last_seq <= ? AND f_status = closed`。
    idx_session_turns_last_seq: { columns: ["f_session_id", "f_last_seq"] },
  },
});
