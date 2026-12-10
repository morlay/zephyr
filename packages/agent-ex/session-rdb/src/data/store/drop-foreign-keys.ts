// 历史库去外键：一次性的表重建（SQLite）/ 约束删除（PostgreSQL）。
//
// 为什么要有它：外键在本仓已经**不支持**（`zephyr-rdb` 的 `defineTable` 拒绝、SQLite 也不再 `PRAGMA foreign_keys = ON`），
// 但历史库的表定义文本里还留着 `REFERENCES`——SQLite 只能在建表时内联外键，摘掉它必须重建表；
// PostgreSQL 是命名约束，`DROP CONSTRAINT` 即可。
//
// **在打开路径上跑**：表结构必须在任何读写之前定稿，半迁移的库会带着外键写下去。代价是一次性的：
// `t_events` / `t_session_events` 是百万行级，重建是分钟级动作，升级后的第一次打开会慢。
import { fragment, shapeReader, type Database, type TableDef } from "@morlay/zephyr-rdb";
import { catalog } from "../entities/index.ts";
import { rebuildTable } from "./table-rebuild.ts";

/**
 * 摘掉历史库里的外键，返回动过的表数。
 *
 * 幂等：没有外键的表直接跳过（第二次调用是空操作）。
 * @param database - 迁移事务的执行面。
 * @returns 重建 / 删过约束的表数。
 */
export async function dropForeignKeys(database: Database): Promise<number> {
  const reader = shapeReader(database);
  let changed = 0;
  for (const table of catalog) {
    const foreignKeys = await database.dialect.readForeignKeys(
      reader,
      table.name,
      database.schema,
    );
    if (foreignKeys.length === 0) continue;
    if (database.dialect.name === "sqlite") {
      await rebuildWithoutForeignKeys(database, table);
    } else {
      const target = database.dialect.tableName(table.name, database.schema);
      for (const name of foreignKeys) {
        await database.run(
          fragment(`ALTER TABLE ${target} DROP CONSTRAINT IF EXISTS ${database.dialect.quote(name)}`),
        );
      }
    }
    changed += 1;
  }
  return changed;
}

// SQLite 摘外键只有一条路：建新表（不带 REFERENCES）→ 搬数据 → 换名 → 重建索引。共用 `rebuildTable`
// （列清单按表定义生成，别手写）。外键检查已由连接关掉，所以 `DROP TABLE` 不会级联删子表。
async function rebuildWithoutForeignKeys(database: Database, table: TableDef): Promise<void> {
  await rebuildTable(database, table, { suffix: "__fk_free" });
}
