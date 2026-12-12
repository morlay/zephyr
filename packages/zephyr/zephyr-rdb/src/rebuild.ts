// 按表定义把一张表「改回定义的样子」：两方言各自的最短路径，都从同一份 `TableShape` 算。
//
// 为什么这一层必须有它：`planSchema` 能算出「表定义把唯一约束的列改了」，但 SQLite 改不动表级的
// `UNIQUE (...)`——`DROP INDEX` 删不掉 `sqlite_autoindex_*`（它们是表内约束的产物，见 `IndexShape.origin`），
// 唯一的做法是「建新表 → 搬数据 → 换名 → 重建索引」。PostgreSQL 不必重写表（`DROP CONSTRAINT` /
// `ADD CONSTRAINT` 就够），但同一份判定要覆盖它的等价路径，所以两条路都在这里。
//
// 这里只**生成**语句（纯函数，`planSchema` 与用例都能不连库地看）：执行顺序与事务边界归 `ensureSchema`。
import type { ColumnDef, TableDef } from "./defs.ts";
import {
  addColumnSql,
  addUniqueConstraintSql,
  createIndexSql,
  createTableSql,
  dropConstraintSql,
  dropIndexSql,
  sameColumns,
  type Dialect,
  type IndexShape,
  type TableShape,
} from "./dialect.ts";

export interface RebuildOptions {
  // PostgreSQL 的 schema（SQLite 忽略）。
  readonly schema?: string;
  // 库里现有的表名：暂存表名要避开它们（同一个库里的两张表同时重建也不撞名）。
  readonly tables?: readonly string[];
  // 逐列搬运表达式：`selectOf(column)` 给这一列在 `INSERT … SELECT` 里的**源**表达式，缺省是带引号的列名。
  // 它是「重建时顺便把老值折一下」的唯一口子（例如 `COALESCE("f_parent_session", '')`）。
  // **只 SQLite 生效**：PostgreSQL 那条分支不搬数据（原地改约束），没有这一步，硬塞进来就是装作支持。
  readonly selectOf?: (column: string) => string;
}

/**
 * 重建一张表要执行的全部 DDL（至少一条）。
 * @param dialect - 方言（决定是整表重写还是删约束 + 补约束）。
 * @param table - 表定义（`catalog` 里的那一份，重建后库里的形状就等于它）。
 * @param shape - 库里现在的形状（决定搬哪些列、删哪些约束）。
 * @param options - `schema`：PostgreSQL 的 schema；`tables`：库里现有的表名（暂存表名避让）。
 * @returns 按执行顺序排好的语句。
 */
export function rebuildStatements(
  dialect: Dialect,
  table: TableDef,
  shape: TableShape,
  options: RebuildOptions = {},
): readonly string[] {
  return dialect.name === "sqlite"
    ? sqliteRebuildStatements(dialect, table, shape, options)
    : postgresRebuildStatements(dialect, table, shape, options);
}

// 暂存表名按表名派生（一次对齐里两张表同时重建也各是各的），并避开库里已有的同名表。
function stagedName(table: string, tables: readonly string[] | undefined): string {
  const taken = new Set(tables ?? []);
  let candidate = `${table}__rebuild`;
  for (let round = 2; taken.has(candidate); round += 1) candidate = `${table}__rebuild_${round}`;
  return candidate;
}

// SQLite：没有「改约束」这条路，只能按定义重写整张表。
function sqliteRebuildStatements(
  dialect: Dialect,
  table: TableDef,
  shape: TableShape,
  options: RebuildOptions,
) {
  const staged = stagedName(table.name, options.tables);
  const current = dialect.tableName(table.name, options.schema);
  const next = dialect.tableName(staged, options.schema);
  // **只搬旧表真有的列**：定义里新增的列由新表的 DEFAULT 补，否则「按定义列清单去 SELECT 旧表」
  // 会报 `no such column`（老库 / 老形状的库都会踩）。
  const shared = Object.keys(table.columns).filter((column) => shape.columns.has(column));
  if (shared.length === 0) {
    throw new Error(
      `zephyr-rdb: cannot rebuild '${table.name}': the database table shares no column with the definition`,
    );
  }
  const columns = shared.map((column) => dialect.quote(column)).join(", ");
  // 源表达式可以逐列替换（老值要折一下时用），缺省就是同名列。
  const sources = shared.map((column) => options.selectOf?.(column) ?? dialect.quote(column));
  return [
    // 建表语句按定义生成，只把表名换成暂存名（列、主键、唯一约束、CHECK 都在里面）。
    createTableSql(dialect, { ...table, name: staged }, options.schema),
    `INSERT INTO ${next} (${columns}) SELECT ${sources.join(", ")} FROM ${current}`,
    `DROP TABLE ${current}`,
    `ALTER TABLE ${next} RENAME TO ${dialect.quote(table.name)}`,
    // 索引随旧表一起没了：按定义重建。**`unique` 恒为 `false`**——唯一性由表定义的 UNIQUE 约束负责，
    // 传 `true` 会把普通索引建成唯一索引（会话分叉共享同一个 `f_event_id` 时一插就撞）。
    ...Object.entries(table.indexes ?? {}).map(([name, index]) =>
      createIndexSql(dialect, table, name, index, false, options.schema),
    ),
  ];
}

// 普通补列和 PostgreSQL 原地重建都可能遇到已有数据，NOT NULL 列必须有默认值。
export function addColumnStatement(
  dialect: Dialect,
  table: string,
  name: string,
  column: ColumnDef,
  schema?: string,
): string {
  if (column.notNull === true && column.default === undefined) {
    throw new Error(
      `zephyr-rdb: cannot add NOT NULL column '${table}.${name}' without a default to an existing table`,
    );
  }
  return addColumnSql(dialect, table, name, column, schema);
}

// PostgreSQL 不重写表：重建会跳过普通补列，必须在索引和唯一约束引用新列之前补齐。
function postgresRebuildStatements(
  dialect: Dialect,
  table: TableDef,
  shape: TableShape,
  options: RebuildOptions,
): readonly string[] {
  const statements: string[] = [];
  for (const [name, column] of Object.entries(table.columns)) {
    if (shape.columns.has(name)) continue;
    statements.push(addColumnStatement(dialect, table.name, name, column, options.schema));
  }
  const indexShapes = [...(shape.indexShapes ?? new Map<string, IndexShape>())];
  const uniques = Object.entries(table.uniques ?? {});
  const dropped = new Set<string>();
  const keepUnique = (columns: readonly string[]): boolean =>
    uniques.some(([, unique]) => sameColumns(unique.columns, columns));
  const dropIndex = (name: string): void => {
    if (dropped.has(name)) return;
    dropped.add(name);
    statements.push(dropIndexSql(dialect, name, options.schema));
  };
  // ⓪ 库里的外键：本层不生成（`defineTable` 拒绝 `references`），历史库带着它重建一次就摘掉。
  // SQLite 那条分支靠整表重写天然摘掉；这里要显式删约束（名字是 `pg_constraint` 给的）。
  for (const name of shape.foreignKeys ?? []) {
    dropped.add(name);
    statements.push(dropConstraintSql(dialect, table.name, name, options.schema));
  }
  // ① 按定义不该留下的唯一约束 / 唯一索引（等价的那条留着，不动）。
  for (const [name, actual] of indexShapes) {
    if (!actual.unique || keepUnique(actual.columns)) continue;
    if (actual.origin === "constraint") {
      dropped.add(name);
      statements.push(dropConstraintSql(dialect, table.name, name, options.schema));
    } else if (actual.origin === "index") {
      dropIndex(name);
    }
    // `primary-key` 落在 else：主键删不掉，也不归「唯一约束」管。
  }
  // ② 定义里的普通索引：缺的补、形状不对的换（整表重建时别的 change 都被跳过，只能在这里做）。
  for (const [name, index] of Object.entries(table.indexes ?? {})) {
    const actual = shape.indexShapes?.get(name);
    if (actual !== undefined && !actual.unique && sameColumns(actual.columns, index.columns))
      continue;
    if (actual !== undefined) dropIndex(name);
    statements.push(createIndexSql(dialect, table, name, index, false, options.schema));
  }
  // ③ 定义里的唯一约束：没有「留着且列相同」的那条，就按定义补一个约束形态的（名字仍是定义里的）。
  for (const [name, unique] of uniques) {
    const kept = indexShapes.some(
      ([other, actual]) =>
        actual.unique && !dropped.has(other) && sameColumns(actual.columns, unique.columns),
    );
    if (kept) continue;
    statements.push(
      addUniqueConstraintSql(dialect, table.name, name, unique.columns, options.schema),
    );
  }
  return statements;
}
