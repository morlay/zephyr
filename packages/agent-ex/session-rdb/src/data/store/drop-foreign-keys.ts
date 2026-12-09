// 历史库去外键：一次性的表重建（SQLite）/ 约束删除（PostgreSQL）。
//
// 为什么要有它：外键在本仓已经**不支持**（`zephyr-rdb` 的 `defineTable` 拒绝、SQLite 也不再 `PRAGMA foreign_keys = ON`），
// 但历史库的表定义文本里还留着 `REFERENCES`——SQLite 只能在建表时内联外键，摘掉它必须重建表；
// PostgreSQL 是命名约束，`DROP CONSTRAINT` 即可。
//
// 为什么是 `offline: true` 的迁移：`t_events` / `t_session_events` 是百万行级，重建是分钟级动作，
// 不能挂在打开库的同步路径上；由 `sessionAdmin/organize`（已经要求没有运行中会话）显式执行。
import {
  createIndexSql,
  createTableSql,
  fragment,
  shapeReader,
  type Database,
  type TableDef,
} from "@morlay/zephyr-rdb";
import { catalog } from "../entities/index.ts";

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

// SQLite 摘外键只有一条路：建新表（不带 REFERENCES）→ 搬数据 → 换名 → 重建索引。
// 外键检查已由连接关掉（`PRAGMA foreign_keys = OFF`），所以 `DROP TABLE` 不会级联删子表。
async function rebuildWithoutForeignKeys(database: Database, table: TableDef): Promise<void> {
  const name = table.name;
  const staged = `${name}__fk_free`;
  const dialect = database.dialect;
  // 建表语句按定义生成（已不带外键），只把表名换成暂存名。
  const createSql = createTableSql(dialect, table).replace(`"${name}"`, `"${staged}"`);
  await database.run(fragment(createSql));
  const columns = Object.keys(table.columns)
    .map((column) => `"${column}"`)
    .join(", ");
  await database.run(
    fragment(`INSERT INTO "${staged}" (${columns}) SELECT ${columns} FROM "${name}"`),
  );
  await database.run(fragment(`DROP TABLE "${name}"`));
  await database.run(fragment(`ALTER TABLE "${staged}" RENAME TO "${name}"`));
  // 索引随旧表一起删掉了：按定义重建（唯一约束在表定义里，已经跟着新表建好）。
  for (const [indexName, index] of Object.entries(table.indexes ?? {})) {
    await database.run(fragment(createIndexSql(dialect, table, indexName, index, false)));
  }
}
