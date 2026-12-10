// `t_attachment_refs` 从「按会话归属」改成「按事件归属」：老库重建这张索引表，然后整表回填。
//
// 为什么可以整表重来：这张表是**派生数据**（设计里写明：可以清空重建，回填就是它的 rebuild）。
// 老形状的列（`f_session_id` + `f_event_seq`）与新形状（`f_event_id`）之间要靠桥接行翻译，
// 而「按事件重新扫一遍 `t_events`」比那步翻译更简单、也不需要担心同一事件被多个会话桥接时的去重。
//
// 幂等：新形状（或表根本不存在）直接返回 `false`（不记账，下次打开再判一次——一次 shape 读）。
import {
  createTableSql,
  fragment,
  shapeReader,
  type Database,
} from "@morlay/zephyr-rdb";
import { attachmentRefs } from "../entities/index.ts";
import { backfillAttachmentRefs } from "./attachments.ts";
import { ensureIndexes } from "./table-rebuild.ts";

/**
 * 把 `t_attachment_refs` 重建成按事件归属的形状并回填。
 * @param database - 迁移事务的执行面。
 * @returns 这次是否真的重建了（老形状才 `true`）。
 */
export async function rebuildAttachmentRefsByEvent(
  database: Database,
): Promise<{ readonly rebuilt: boolean; readonly written: number }> {
  const shape = await database.dialect.readShape(
    shapeReader(database),
    attachmentRefs.name,
    database.schema,
  );
  const legacy = shape?.columns.has("f_session_id") === true;
  if (!legacy) return { rebuilt: false, written: 0 };

  const dialect = database.dialect;
  await database.run(
    fragment(`DROP TABLE ${dialect.tableName(attachmentRefs.name, database.schema)}`),
  );
  await database.run(fragment(createTableSql(dialect, attachmentRefs)));
  await ensureIndexes(database, attachmentRefs);
  // 回填：按 `t_events` 重新扫一遍（引用在事件载荷里，与归属形状无关）。
  const { written } = await backfillAttachmentRefs(database);
  return { rebuilt: true, written };
}
