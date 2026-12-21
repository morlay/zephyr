import { defineTable } from "@morlay/zephyr-rdb";

// 继承：一个子会话最多一条，描述「我的前缀来自谁、到哪一行为止」。
//
// 前缀的事件行不再复制进子会话（`t_session_events` 只有切点之后的行），读路径按这条行把
// 父段拼回自己的段前面；多级 fork 沿链展开。见
// `.agents/designs/20261209-会话日志、派生与继承.md` 的「行为与边界」9（读）与「接口与契约」4。
export const sessionInheritance = defineTable({
  name: "t_session_inheritance",
  columns: {
    // 子会话（主键：一个会话只有一条继承行）。
    f_session_id: { type: "text", primaryKey: true, notNull: true },
    f_parent_session_id: { type: "text", notNull: true },
    // 语义边界（含）：前缀覆盖到的最后一个**完整闭合**回合；切点落在回合中间时这是那个之前的一回合。
    f_upto_turn: { type: "integer", notNull: true },
    // 读路径边界（含）：前缀的最后一行 seq；本会话自己的行从这个 seq 之后开始。
    f_upto_seq: { type: "integer", notNull: true },
    // 切点那一行的**事件 id**：只记 seq 的话，父被截断后从同一 seq 重新写，子会话借的前缀会静默换成别的内容。
    // 老库加 NOT NULL 列必须有 default（回填见迁移 `20261214-rewind-soft-delete`）。
    f_upto_event_id: { type: "text", notNull: true, default: "" },
    // fork | edit | retry：派生动作的种类（写入口给，读路径不看）。
    f_mode: { type: "text", notNull: true },
    f_created_at: { type: "bigint", notNull: true },
  },

  indexes: {
    // 删除保护与链展开的反向查询：这个会话是谁的父。
    idx_session_inheritance_parent: { columns: ["f_parent_session_id"] },
  },
});
