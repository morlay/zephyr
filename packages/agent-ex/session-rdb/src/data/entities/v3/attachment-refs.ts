import { defineTable } from "@morlay/zephyr-rdb";

// 附件引用索引：**一条事件引用了哪个附件对象**（`sha256:<hex>`，内容寻址）。
//
// 为什么要有这张表：上游 `attachment-local` 明确不删对象（README：never deleted automatically），
// 而引用藏在事件载荷里。回收要在「数据整理」里一次问出「还有谁引用它」，扫百万行事件 JSON 做不到——
// 所以引用在写入时落成索引（`data/store/attachments.ts`），回收只做「磁盘对象 − 索引引用集」的差集。
// 设计见 `.agents/designs/20261209-附件引用索引与回收.md`。
export const attachmentRefs = defineTable({
  name: "t_attachment_refs",
  columns: {
    f_session_id: { type: "text", notNull: true },
    f_event_seq: { type: "integer", notNull: true },
    // 只存 `sha256:<hex>`：磁盘布局（objects / file-objects / files）归上游，不在这里复制。
    f_attachment_id: { type: "text", notNull: true },
    // image | file：载荷里 part 的类型。
    f_kind: { type: "text", notNull: true },
    f_created_at: { type: "bigint", notNull: true },
  },

  // 主键：一条事件可引用多个附件，同一事件同一个附件只记一行（写路径去重）。
  uniques: { uq_attachment_refs_ref: { columns: ["f_session_id", "f_event_seq", "f_attachment_id"] } },

  indexes: {
    // 回收时问「还有谁引用它」：反向索引，一次扫索引就够。
    idx_attachment_refs_object: { columns: ["f_attachment_id"] },
  },
});
