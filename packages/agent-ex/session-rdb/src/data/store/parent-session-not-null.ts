// `f_parent_session` 改成 `NOT NULL DEFAULT ''`：空串 = 没有父。
//
// 为什么要它：可空让「没有父」与「不知道父」两件事撞在同一个 NULL 上，孤儿判据只能靠猜
// （真机上就是「父一删、子代理会话跟着永久消失」与「NULL 的那批下次整理被删光」两种事故）。
// 改成空串之后，「有父」永远是一个能 join 的真 id，判据与索引都直接了当。
//
// 两条方言两条路：
// - SQLite 改不动列约束，只能原地重建（共用 `rebuildTable`；搬数据时 `NULL → ''`）；
// - PostgreSQL 直接改列（`SET DEFAULT` / `UPDATE` / `SET NOT NULL`），三者都幂等。
// 幂等判据：列已经满足「NOT NULL + 默认值是空串」就跳过（重建是几百行的一次性动作，不该每次打开都做）。
import { fragment, shapeReader, type ColumnShape, type Database } from "@morlay/zephyr-rdb";
import { sessions } from "../entities/index.ts";
import { ensureIndexes, rebuildTable } from "./table-rebuild.ts";

/**
 * 把 `t_sessions.f_parent_session` 收敛成 `NOT NULL DEFAULT ''`，并保证它的索引在。
 * @param database - 迁移事务的执行面。
 * @returns 这次是否真的重建 / 改过列（幂等：已经合规就 `false`）。
 */
export async function normalizeParentSessionColumn(database: Database): Promise<boolean> {
  const table = sessions;
  const sqlite = database.dialect.name === "sqlite";
  const compliant = sqlite
    ? await sqliteColumnCompliant(database)
    : await postgresColumnCompliant(database, table);
  if (!compliant) {
    if (sqlite) {
      // 搬数据时把老库的 NULL 折成空串：新表的列是 `NOT NULL DEFAULT ''`，不折会插入失败。
      await rebuildTable(database, table, {
        suffix: "__parent_not_null",
        selectOf: (column) =>
          column === "f_parent_session" ? `COALESCE("${column}", '')` : `"${column}"`,
      });
    } else {
      const target = database.dialect.tableName(table.name, database.schema);
      await database.run(fragment(`UPDATE ${target} SET "f_parent_session" = '' WHERE "f_parent_session" IS NULL`));
      await database.run(fragment(`ALTER TABLE ${target} ALTER COLUMN "f_parent_session" SET DEFAULT ''`));
      await database.run(fragment(`ALTER TABLE ${target} ALTER COLUMN "f_parent_session" SET NOT NULL`));
    }
  }
  // 索引单独保证一次：重建会跟着表定义重建，没重建的老库（只是缺索引）也要补上。
  await ensureIndexes(database, table);
  return !compliant;
}

// SQLite：`PRAGMA table_info` 里 `f_parent_session` 的 `notnull = 1` 且默认值是空串。
async function sqliteColumnCompliant(database: Database): Promise<boolean> {
  const rows = await database.read<{ name: string; notnull: number; dflt_value: string | null }>(
    fragment('PRAGMA table_info("t_sessions")'),
  );
  const column = rows.find((row) => row.name === "f_parent_session");
  if (column === undefined) return false;
  return column.notnull === 1 && column.dflt_value === "''";
}

// PostgreSQL：`information_schema.columns` 上 `is_nullable = NO` 且默认值以空串结尾（`::text` 转换会跟在后面）。
async function postgresColumnCompliant(
  database: Database,
  table: typeof sessions,
): Promise<boolean> {
  const shape = await database.dialect.readShape(shapeReader(database), table.name, database.schema);
  const column: ColumnShape | undefined = shape?.columnShapes?.get("f_parent_session");
  if (column === undefined) return false;
  // 默认值在 PG 里读回来是 `''::text` 这种原文：只认「以空串字面量开头」。
  return column.notNull && (column.defaultValue ?? "").startsWith("''");
}
