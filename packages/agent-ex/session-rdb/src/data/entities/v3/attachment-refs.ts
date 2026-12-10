import { defineTable } from "@morlay/zephyr-rdb";

// 附件引用索引：**一条事件引用了哪个附件对象**（`sha256:<hex>`，内容寻址）。
//
// 为什么要有这张表：上游 `attachment-local` 明确不删对象（README：never deleted automatically），
// 而引用藏在事件载荷里。回收要在「数据整理」里一次问出「还有谁引用它」，扫百万行事件 JSON 做不到——
// 所以引用在写入时落成索引（`data/store/attachments.ts`），回收只做「磁盘对象 − 索引引用集」的差集。
//
// **归属是「事件」不是「会话」**：事件行（`t_events`）是全局唯一的，同一个事件可以被父会话的桥接行与
// 被物化后的子会话桥接行同时引用。按会话归属时，删掉一个会话就会把「别人还在用的那张图」的引用删掉
// （v4 的删除不删事件行与桥接行），下一次整理就把它当孤儿从磁盘删掉——**删 A 会话把 B 会话的图删了**。
// 按事件归属之后，「还在被引用吗」只有一种问法：这个事件还在 `t_session_events` 里有桥接行吗。
// 设计见 `.agents/designs/20261209-附件引用索引与回收.md`。
export const attachmentRefs = defineTable({
  name: "t_attachment_refs",
  columns: {
    // 事件 id（`t_events.f_event_id` 的品牌值，写路径铸的那一个）。
    f_event_id: { type: "text", notNull: true },
    // 只存 `sha256:<hex>`：磁盘布局（objects / file-objects / files）归上游，不在这里复制。
    f_attachment_id: { type: "text", notNull: true },
    // image | file：载荷里 part 的类型。
    f_kind: { type: "text", notNull: true },
    f_created_at: { type: "bigint", notNull: true },
  },

  // 主键：一条事件可引用多个附件，同一事件同一个附件只记一行（写路径去重）。
  uniques: { uq_attachment_refs_ref: { columns: ["f_event_id", "f_attachment_id"] } },

  indexes: {
    // 回收时问「还有谁引用它」：反向索引，一次扫索引就够。
    idx_attachment_refs_object: { columns: ["f_attachment_id"] },
    // 按事件删（截断 / 整段重写 / 收悬空引用）：正向索引。
    idx_attachment_refs_event: { columns: ["f_event_id"] },
  },
});
