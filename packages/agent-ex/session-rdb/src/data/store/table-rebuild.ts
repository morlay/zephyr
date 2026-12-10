// 表的**原地重建**：SQLite 改不动列（NOT NULL / 默认值 / 去外键都只能在建表时写），只能
// 「建新表 → 搬数据 → 换名 → 重建索引」。两条迁移共用它（去外键、parent 列改 NOT NULL），
// 所以它只认一件事：怎么把每列从旧表搬到新表（`selectOf`）。
//
// 为什么必须共用：手写 19 列的 INSERT 会在下一次加列时静默漏列；按表定义生成列清单就不会。
import {
  createIndexSql,
  createTableSql,
  fragment,
  shapeReader,
  type Database,
  type TableDef,
} from "@morlay/zephyr-rdb";

/**
 * 按**当前表定义**重建一张表（索引随定义重建，唯一约束在建表时内联）。
 * @param database - 迁移事务的执行面。
 * @param table - 表定义（`catalog` 里的那一份）。
 * @param options - `suffix`：暂存表名后缀（同库两次重建不能撞名）；`selectOf`：逐列的搬运表达式。
 */
export async function rebuildTable(
  database: Database,
  table: TableDef,
  options: { readonly suffix: string; readonly selectOf?: (column: string) => string },
): Promise<void> {
  const name = table.name;
  const staged = `${name}${options.suffix}`;
  const dialect = database.dialect;
  // 建表语句按定义生成，只把表名换成暂存名（列、唯一约束都在里面）。
  const createSql = createTableSql(dialect, table).replace(`"${name}"`, `"${staged}"`);
  await database.run(fragment(createSql));
  // **只搬旧表里真有的列**：定义里新增的列（例如 `f_deleted_at`）由新表的 DEFAULT 补，
  // 否则「按定义列清单去 SELECT 旧表」会报 `no such column`（老库 / 老形状的用例都会踩）。
  const shape = await database.dialect.readShape(shapeReader(database), name, database.schema);
  const present = Object.keys(table.columns).filter((column) => shape?.columns.has(column) !== false);
  const columns = present.map((column) => `"${column}"`);
  const sources = present.map((column) => options.selectOf?.(column) ?? `"${column}"`);
  await database.run(
    fragment(
      `INSERT INTO "${staged}" (${columns.join(", ")}) SELECT ${sources.join(", ")} FROM "${name}"`,
    ),
  );
  await database.run(fragment(`DROP TABLE "${name}"`));
  await database.run(fragment(`ALTER TABLE "${staged}" RENAME TO "${name}"`));
  // 索引随旧表一起删掉了：按定义重建（唯一约束在表定义里，已经跟着新表建好）。
  for (const [indexName, index] of Object.entries(table.indexes ?? {})) {
    await database.run(fragment(createIndexSql(dialect, table, indexName, index, false)));
  }
}

/**
 * 保证一张表的索引都在（重建之后 / 老库补索引都走它）：已存在的索引跳过。
 * @param database - 迁移事务的执行面。
 * @param table - 表定义。
 */
export async function ensureIndexes(database: Database, table: TableDef): Promise<void> {
  const dialect = database.dialect;
  for (const [indexName, index] of Object.entries(table.indexes ?? {})) {
    // **`unique` 恒为 `false`**：这里保证的是「表定义里那些普通索引都在」，唯一性由表定义的 UNIQUE 约束负责。
    // 传 `true` 会把 `idx_*` 建成 `CREATE UNIQUE INDEX`——而 fork 的前缀共享正是多个会话引用同一个
    // `f_event_id`，一插第二条就撞。
    await database.run(fragment(createIndexSql(dialect, table, indexName, index, false)));
  }
}
