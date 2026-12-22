// 标题搜索键 `f_title_lower` 的回填：老库只有 `f_title`，新列由 `ensureSchema` 加上（空值）。
//
// 归一在**应用层**做（`toLowerCase()`）而不是 SQL `lower()`：SQLite 的 `lower` 只折 ASCII，与写路径
// （`backend-rdb.ts` 的 `#refreshTitle`）不是同一口径；搜索键要与写入时算的那份逐字一致。
// 幂等判据是「还有没有 `f_title` 有值、`f_title_lower` 为空的行」：重跑只做剩下的。
import { E, type Database } from "@morlay/zephyr-rdb";
import { sessions } from "../entities/index.ts";

// 每轮取多少行：逐行 update 在打开事务里跑，分批避免一次把全表读进内存。
const BATCH = 500;

/**
 * 按写路径同一口径（`toLowerCase()`）回填标题搜索键。
 *
 * @param database - 迁移事务的执行面。
 * @returns 这次回填的行数。
 */
export async function backfillTitleLower(
  database: Database,
): Promise<{ readonly written: number }> {
  const table = sessions.table(database);
  let written = 0;
  for (;;) {
    const rows: { readonly id: string; readonly title: string | null }[] = [];
    for await (const row of table
      .select({ id: table.f_session_id, title: table.f_title })
      .where(E.and(E.isNotNull(table.f_title), E.isNull(table.f_title_lower)))
      .limit(BATCH)) {
      rows.push(row);
    }
    if (rows.length === 0) return { written };
    for (const row of rows) {
      await table.update(
        { f_title_lower: (row.title ?? "").toLowerCase() },
        E.eq(table.f_session_id, row.id),
      );
      written += 1;
    }
  }
}
