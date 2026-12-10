// `t_attachment_refs` 从「按会话归属」改成「按事件归属」：老形状的表**先删掉**，新表由结构对齐建，再整表回填。
//
// 为什么可以整表重来：这张表是**派生数据**（设计里写明：可以清空重建，回填就是它的 rebuild）。
// 老形状的列（`f_session_id` + `f_event_seq`）与新形状（`f_event_id`）之间要靠桥接行翻译，
// 而「按事件重新扫一遍 `t_events`」比那步翻译更简单、也不需要担心同一事件被多个会话桥接时的去重。
//
// **为什么删表要发生在 `runMigrations` 之前**：`ensureSchema` 在每个迁移事务的第一件事就是按定义对齐——
// 给旧表 `ADD COLUMN f_event_id NOT NULL` 时没有默认值会直接抛（`assertAddable`），就算给了默认值，
// 旧库里同一个附件被多条事件引用，加完列 `(f_event_id='', f_attachment_id)` 会重复，唯一索引也建不上。
// 所以「旧形状就 DROP」必须抢在结构对齐前面（`open.ts` 调的 `dropLegacyAttachmentRefs`），
// 之后 `ensureSchema` 看到表不存在，直接按新定义 CREATE；本文件只负责**回填**。
import { fragment, shapeReader, type Database } from "@morlay/zephyr-rdb";
import { attachmentRefs } from "../entities/index.ts";
import { backfillAttachmentRefs } from "./attachments.ts";

/**
 * 老形状（还有 `f_session_id` 列）的 `t_attachment_refs` 直接删掉；新形状或表不存在时什么都不做。
 *
 * 必须在 `runMigrations`（它的第一个动作是结构对齐）之前调用，理由见文件头。
 * @param database - 打开事务的执行面。
 * @returns 是否真的删了一张老形状的表。
 */
export async function dropLegacyAttachmentRefs(database: Database): Promise<boolean> {
  const shape = await database.dialect.readShape(
    shapeReader(database),
    attachmentRefs.name,
    database.schema,
  );
  if (shape === undefined) return false;
  if (!shape.columns.has("f_session_id")) return false;
  await database.run(
    fragment(`DROP TABLE ${database.dialect.tableName(attachmentRefs.name, database.schema)}`),
  );
  return true;
}

/**
 * 按事件重扫 `t_events` 回填引用索引（幂等：主键冲突忽略，重跑只补差额）。
 * @param database - 迁移事务的执行面。
 * @returns 这次写入的引用行数。
 */
export async function backfillAttachmentRefsByEvent(
  database: Database,
): Promise<{ readonly written: number }> {
  return await backfillAttachmentRefs(database);
}
