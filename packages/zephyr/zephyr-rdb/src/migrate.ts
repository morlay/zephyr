import {
  createIndexSql,
  createTableSql,
  dropColumnSql,
  dropIndexSql,
  sameColumns,
  sameIndex,
  type Dialect,
  type IndexTarget,
  type IndexShape,
  type TableShape,
} from "./dialect.ts";
import type { Catalog, ColumnDef, ColumnTypeName, TableDef } from "./defs.ts";
import { migrationTables, tableNames } from "./database/capabilities.ts";
import type { Database } from "./database/types.ts";
import { shapeReader } from "./database/wrap.ts";
import { fragment } from "./fragment.ts";
import { addColumnStatement, rebuildStatements, type RebuildOptions } from "./rebuild.ts";

// 迁移账本的表名（定义在 `migration.ts`，由 `runMigrations` 自管）：它不出现在业务 catalog 里，
// 但也不算 orphan——账本的增删不归结构对齐管。
export const SCHEMA_MIGRATIONS_TABLE = "t_schema_migrations";

// 一条结构变更（按顺序执行）。
export interface SchemaChange {
  readonly table: string;
  readonly kind:
    | "create-table"
    | "add-column"
    | "create-index"
    | "drop-index"
    | "drop-column"
    // 表定义与库里的形状差在「删不掉的约束」上（SQLite 的表内 UNIQUE）：只能按定义重写这张表。
    | "rebuild-table";
  // 第一条 DDL（`rebuild-table` 是多条，全量在 `statements`）。
  readonly statement: string;
  // 一条 change 需要多条语句才完成时给全量：`rebuild-table` 在 SQLite 上是「建暂存表 → 搬数据 →
  // 删旧表 → 换名 → 重建索引」，在 PostgreSQL 上是「补列 → 删约束 / 删索引 → 补约束 / 补索引」。
  readonly statements?: readonly string[];
}

// 漂移的两类：库里已有的表「同名不同形」，以及库里有、catalog 没有的表（orphan）。
// `fix` 说这条能不能自动修——`auto` 会进 `changes`（重建索引这类可逆操作），`manual` 只报告
//（改列类型 / 可空 / 默认值、删 orphan 表都要人决定）。
export type SchemaDriftKind =
  | "column-type"
  | "column-nullability"
  | "column-default"
  | "column-collation"
  | "index-columns"
  | "index-expression"
  | "index-uniqueness"
  | "missing-unique"
  // 库里有外键：本层不支持（表定义里已经没有这一位），要由各域的一次性迁移重建表摘掉。
  | "foreign-key"
  // 库里有、catalog 没有的表：只报告，不生成任何 DDL（尤其不删表）。
  | "orphan";

export interface SchemaDrift {
  readonly table: string;
  readonly kind: SchemaDriftKind;
  readonly fix: "auto" | "manual";
  // 给调用方可读的现状（例如 `t_items.f_count: defined integer, database has text`）。
  readonly detail: string;
}

// 一次结构对齐的计划：`changes` 是要执行的，`drift` 是要报给人看的。
export interface SchemaPlan {
  readonly changes: readonly SchemaChange[];
  readonly drift: readonly SchemaDrift[];
}

// `ensureSchema` 的结果：执行了哪些语句 + 报告了哪些漂移。
export interface SchemaResult {
  readonly statements: readonly string[];
  readonly drift: readonly SchemaDrift[];
}

export interface EnsureSchemaOptions {
  // PostgreSQL 的 schema（省略即 `database.schema`，再缺省是 `public`）；SQLite 忽略。
  schema?: string;
  // 允许删掉定义里已经不存在、且确实多出来的列（默认关闭：升级不丢数据）。
  allowDestructive?: boolean;
  // 需要看到实际执行的语句时（排查 / 测试）。
  onStatement?: (statement: string) => void;
}

// 库里的类型文本 → 可比较的类型名（PostgreSQL 的 `character varying`、`int8` 这类别名都归到一处）。
function typeKey(raw: string): string {
  const text = raw.trim().toLowerCase().replace(/\s+/gu, " ");
  if (text === "bigint" || text === "int8") return "bigint";
  if (text === "boolean" || text === "bool") return "boolean";
  if (text.startsWith("character varying") || text === "varchar" || text === "text") return "text";
  // BLOB 在 SQLite 的声明类型就是 `BLOB`，在 PostgreSQL 是 `bytea`：同一个列类型名。
  if (text === "blob" || text === "bytea") return "blob";
  if (["integer", "int", "int4", "serial", "serial4"].includes(text)) return "integer";
  return text;
}

/** 只读识别既有迁移源。空集表示空库，无法按声明完整读取则返回 undefined。 */
export async function readMigrationSource(
  database: Database,
  required: Catalog,
  optional: Catalog = [],
): Promise<ReadonlySet<string> | undefined> {
  const names = await migrationTables(database);
  if (names === undefined || names.size === 0) return names;
  const tables = [...required, ...optional.filter((table) => names.has(table.name))];
  if (names.size !== tables.length) return undefined;
  const reader = shapeReader(database);
  const { dialect, schema } = database;
  for (const table of tables) {
    if (!names.has(table.name)) return undefined;
    const shape = await dialect.readShape(reader, table.name, schema);
    const columns = shape?.columnShapes;
    if (!columns || columns.size !== Object.keys(table.columns).length) return undefined;
    // 不比普通默认值、普通索引和命名。键按列认，避免重建时误删无关的唯一约束。
    const indexes = [...(shape.indexShapes?.values() ?? [])];
    const primary =
      table.primaryKey ??
      Object.keys(table.columns).filter((name) => table.columns[name]?.primaryKey === true);
    if (
      !sameColumns(indexes.find((index) => index.origin === "primary-key")?.columns ?? [], primary)
    )
      return undefined;
    const keys = Object.values(table.uniques ?? {}).map((key) => key.columns);
    for (const [name, column] of Object.entries(table.columns)) {
      const actual = columns.get(name);
      if (!actual || typeKey(actual.type) !== typeKey(dialect.columnType(column))) return undefined;
      if (column.notNull === true && !actual.notNull) return undefined;
      if (
        column.collate === "code-point" &&
        actual.collation !== undefined &&
        actual.collation !== "C"
      )
        return undefined;
      if (column.type === "serial" && actual.defaultValue?.startsWith("nextval(") !== true)
        return undefined;
      if (column.unique === true) keys.push([name]);
    }
    const unique = indexes.filter((index) => index.unique && index.origin !== "primary-key");
    if (
      keys.some((key) => !unique.some((index) => sameColumns(index.columns, key))) ||
      unique.some((index) => !keys.some((key) => sameColumns(index.columns, key)))
    )
      return undefined;
  }
  return names;
}

// 库里的默认值文本 → 可比较的规范值（PostgreSQL 的 `'x'::text` 与 SQLite 的 `'x'` 归一）。
function defaultKey(raw: string | undefined, type: ColumnTypeName): string | undefined {
  if (raw === undefined) return undefined;
  let text = raw.trim();
  if (text === "" || text.toUpperCase() === "NULL") return undefined;
  text = text.replace(/::[a-z_ ]+(?:\(\d+\))?$/iu, "").trim();
  if (text.startsWith("'") && text.endsWith("'") && text.length >= 2) text = text.slice(1, -1);
  if (type === "boolean") {
    const lower = text.toLowerCase();
    if (lower === "true" || lower === "1") return "true";
    if (lower === "false" || lower === "0") return "false";
  }
  return text;
}

// 表定义里的默认值 → 同一个规范值。
function definedDefault(column: ColumnDef): string | undefined {
  if (column.default === undefined) return undefined;
  const text = String(column.default).trim();
  if (column.type === "boolean") {
    const lower = text.toLowerCase();
    return lower === "true" || lower === "1" ? "true" : "false";
  }
  return text;
}

// 一列的同名不同形：类型 / 可空 / 默认值各报一条，都是 `manual`（改它们要人决定，SQLite 也改不了列）。
function columnDrifts(
  dialect: Dialect,
  table: TableDef,
  name: string,
  column: ColumnDef,
  shape: TableShape,
): SchemaDrift[] {
  const detail = shape.columnShapes?.get(name);
  if (detail === undefined) return [];
  const drifts: SchemaDrift[] = [];
  const expectedType = typeKey(dialect.columnType(column));
  const actualType = typeKey(detail.type);
  if (expectedType !== actualType) {
    drifts.push({
      table: table.name,
      kind: "column-type",
      fix: "manual",
      detail: `${table.name}.${name}: defined ${expectedType}, database has ${actualType}`,
    });
  }
  // 主键列的可空两方言读法不一致（SQLite 的 PRAGMA 说主键列可为空，PostgreSQL 说不可空）；
  // 唯一性由索引判定覆盖，这里跳过，避免跨方言误报。
  const primary = column.primaryKey === true || (table.primaryKey ?? []).includes(name);
  const expectedNotNull = column.notNull === true;
  if (!primary && expectedNotNull !== detail.notNull) {
    drifts.push({
      table: table.name,
      kind: "column-nullability",
      fix: "manual",
      detail: `${table.name}.${name}: defined ${column.notNull === true ? "NOT NULL" : "nullable"}, database has ${detail.notNull ? "NOT NULL" : "NULL"}`,
    });
  }
  // 排序规则只在定义声明了它、且方言读得回来时比（SQLite 的 PRAGMA 不报 collation，默认 BINARY 就是码点序）：
  // 要改排序规则得重建索引，不在自动修复的范围里。
  if (
    column.collate === "code-point" &&
    detail.collation !== undefined &&
    detail.collation !== "C"
  ) {
    drifts.push({
      table: table.name,
      kind: "column-collation",
      fix: "manual",
      detail: `${table.name}.${name}: defined code-point collation, database has ${detail.collation}`,
    });
  }
  // 自增列（serial）的默认值由驱动生成（`nextval` / AUTOINCREMENT），不比较。
  if (column.type !== "serial") {
    const expected = definedDefault(column);
    const actual = defaultKey(detail.defaultValue, column.type);
    if (expected !== actual) {
      drifts.push({
        table: table.name,
        kind: "column-default",
        fix: "manual",
        detail: `${table.name}.${name}: defined default ${expected ?? "none"}, database has ${actual ?? "none"}`,
      });
    }
  }
  return drifts;
}

function indexDrift(
  table: TableDef,
  name: string,
  expected: IndexTarget,
  unique: boolean,
  actual: IndexShape,
): SchemaDrift | undefined {
  if (!sameIndex(actual, expected)) {
    const databaseSide = actual.expression ?? actual.columns.join(", ");
    if (expected.expression !== undefined) {
      return {
        table: table.name,
        kind: "index-expression",
        fix: "auto",
        detail: `${table.name}.${name}: defined expression (${expected.expression}), database has (${databaseSide})`,
      };
    }
    return {
      table: table.name,
      kind: "index-columns",
      fix: "auto",
      detail: `${table.name}.${name}: defined columns (${(expected.columns ?? []).join(", ")}), database has (${databaseSide})`,
    };
  }
  if (actual.unique !== unique) {
    return {
      table: table.name,
      kind: "index-uniqueness",
      fix: "auto",
      detail: `${table.name}.${name}: defined ${unique ? "UNIQUE" : "non-unique"}, database index is ${actual.unique ? "unique" : "non-unique"}`,
    };
  }
  return undefined;
}

// 这次要不要「按定义重写这张表」，以及为什么。
//
// 判据（只在库里的表**已经存在**时成立）：某条 `uniques` 在库里找不到列相同的唯一索引，而库里确实有一个
// **约束形态**（`origin: "constraint"`）的唯一条目——后者是关键：
//
// - 只有独立 `CREATE UNIQUE INDEX` 时，`DROP INDEX` + `CREATE UNIQUE INDEX` 就够（旧路），不该白付一次
//   全表复制；
// - 主键索引（`origin: "primary-key"`）不算：它不是表定义里的唯一约束，删不掉也不该由它驱动重写。
//   漏了这条，`t_links`（复合主键 + 后加唯一约束）这种只会「补一个唯一索引」的表会被整表重写。
//
// 重写是破坏性的（旧表被换掉）：库里还有定义之外的列时，只有 `allowDestructive: true` 才做，否则只报
// 一条 `manual` 漂移——「升级不丢数据」的红线不能因为重建从后门破了。
function tableRebuild(
  dialect: Dialect,
  table: TableDef,
  shape: TableShape,
  options: { schema?: string; allowDestructive?: boolean; tables?: readonly string[] },
): { readonly rebuild: readonly string[] } | { readonly blocked: SchemaDrift } | undefined {
  const uniques = Object.entries(table.uniques ?? {});
  if (uniques.length === 0) return undefined;
  const indexes = [...(shape.indexShapes?.entries() ?? [])];
  const missing = uniques.filter(
    ([, unique]) =>
      !indexes.some(([, actual]) => actual.unique && sameColumns(actual.columns, unique.columns)),
  );
  if (missing.length === 0) return undefined;
  if (!indexes.some(([, actual]) => actual.origin === "constraint")) return undefined;
  // 重建后库里那些「定义里没有的列」就没了：默认不丢数据，要人显式开。
  const extra = [...shape.columns].filter((column) => table.columns[column] === undefined).sort();
  if (extra.length > 0 && options.allowDestructive !== true) {
    return {
      blocked: {
        table: table.name,
        kind: "missing-unique",
        fix: "manual",
        detail: `${table.name}: the unique constraints in the definition no longer match the table, which needs a rebuild; the rebuild would drop ${extra.join(", ")} (not in the definition) — pass allowDestructive to proceed`,
      },
    };
  }
  return { rebuild: rebuildStatements(dialect, table, shape, options) };
}

// 结构差异（纯函数）：缺表建表、缺列补列、缺索引补索引；「同名不同形」与 orphan 表进 drift。
//
// 默认只做「增」（缺表建表、缺列补列、缺索引补索引），不改类型、不删索引；删多出来的列只由
// `allowDestructive: true` 显式打开（旧库升级默认不丢数据）。orphan 表永远只报告：删表不在
// 这里做，也不受 `allowDestructive` 影响。
//
// `tables` 是库里现有的表名（见 `ensureSchema` 的探测）：省略时不知道库里有什么，就不报 orphan。
export function planSchema(
  dialect: Dialect,
  catalog: Catalog,
  shapes: ReadonlyMap<string, TableShape | undefined>,
  options: { schema?: string; allowDestructive?: boolean; tables?: readonly string[] } = {},
): SchemaPlan {
  const changes: SchemaChange[] = [];
  const drift: SchemaDrift[] = [];
  const add = (change: SchemaChange): void => {
    changes.push(change);
  };
  for (const table of catalog) {
    const shape = shapes.get(table.name);
    // 表已经存在，且差在「删不掉的唯一约束」上：整表重写一次，把这张表**其余**的变更一并解决。
    // 顺序很关键——先判重建再判补列 / 补索引：反过来的话「先补列、再重建」等于白做一遍。
    if (shape !== undefined) {
      const decision = tableRebuild(dialect, table, shape, options);
      if (decision !== undefined) {
        if ("blocked" in decision) {
          drift.push(decision.blocked);
          continue;
        }
        const change = rebuildChange(table.name, decision.rebuild);
        if (change !== undefined) {
          add(change);
          continue;
        }
      }
    }
    if (shape === undefined) {
      add({
        table: table.name,
        kind: "create-table",
        statement: createTableSql(dialect, table, options.schema),
      });
    } else {
      for (const [name, column] of Object.entries(table.columns)) {
        if (!shape.columns.has(name)) {
          add({
            table: table.name,
            kind: "add-column",
            statement: addColumnStatement(dialect, table.name, name, column, options.schema),
          });
          continue;
        }
        drift.push(...columnDrifts(dialect, table, name, column, shape));
      }
      if (options.allowDestructive === true) {
        for (const name of shape.columns) {
          if (table.columns[name] !== undefined) continue;
          add({
            table: table.name,
            kind: "drop-column",
            statement: dropColumnSql(dialect, table.name, name, options.schema),
          });
        }
      }
    }
    for (const [name, index] of Object.entries(table.indexes ?? {})) {
      if (shape === undefined || !shape.indexes.has(name)) {
        add({
          table: table.name,
          kind: "create-index",
          statement: createIndexSql(dialect, table, name, index, false, options.schema),
        });
        continue;
      }
      const actual = shape.indexShapes?.get(name);
      if (actual === undefined) continue;
      const reported = indexDrift(table, name, index, false, actual);
      if (reported === undefined) continue;
      drift.push(reported);
      // 索引可重建：先删再建，顺序就是数组顺序（同一张表内按定义顺序执行）。
      add({
        table: table.name,
        kind: "drop-index",
        statement: dropIndexSql(dialect, name, options.schema),
      });
      add({
        table: table.name,
        kind: "create-index",
        statement: createIndexSql(dialect, table, name, index, false, options.schema),
      });
    }
    for (const [name, unique] of Object.entries(table.uniques ?? {})) {
      // 唯一约束的判据是「有没有等价的唯一索引」，不是名字：SQLite 的表级 UNIQUE 会建
      // `sqlite_autoindex_*`，按名字判会误报缺失。
      const equivalent = [...(shape?.indexShapes?.values() ?? [])].some(
        (index) => index.unique && sameColumns(index.columns, unique.columns),
      );
      if (equivalent) continue;
      const actual = shape?.indexShapes?.get(name);
      if (actual !== undefined) {
        const reported =
          indexDrift(table, name, unique, true, actual) ??
          ({
            table: table.name,
            kind: "missing-unique",
            fix: "auto",
            detail: `${table.name}.${name}: unique constraint missing`,
          } satisfies SchemaDrift);
        drift.push(reported);
        if (shape?.indexes.has(name) === true) {
          add({
            table: table.name,
            kind: "drop-index",
            statement: dropIndexSql(dialect, name, options.schema),
          });
        }
      } else {
        drift.push({
          table: table.name,
          kind: "missing-unique",
          fix: "auto",
          detail: `${table.name}.${name}: unique constraint missing`,
        });
      }
      // 旧表上补唯一约束只能走唯一索引（不改表定义）。
      add({
        table: table.name,
        kind: "create-index",
        statement: createIndexSql(dialect, table, name, unique, true, options.schema),
      });
    }
  }
  // 库里有、catalog 没有的表：只报告、不删。删表要人决定，而且它可能正是「表定义被删掉」的信号
  //（删掉账本 / 删旧表又不走迁移时，这是唯一的安全网）。
  const defined = new Set(catalog.map((table) => table.name));
  for (const name of [...(options.tables ?? [])].sort()) {
    if (defined.has(name) || name === SCHEMA_MIGRATIONS_TABLE) continue;
    drift.push({
      table: name,
      kind: "orphan",
      fix: "manual",
      detail: `${name}: in database, not in catalog (reported, not dropped)`,
    });
  }
  return { changes, drift };
}

// 一条重建 change：`statement` 取第一条（调用方只看一条语句时也不会拿到空串）。
function rebuildChange(table: string, statements: readonly string[]): SchemaChange | undefined {
  const first = statements[0];
  if (first === undefined) return undefined;
  return { table, kind: "rebuild-table", statement: first, statements };
}

// 重建那一轮把 SQLite 的锁等待抬到有界值：整表复制期间另一个实例（第二实例 / 桌面端）的写会撞
// `SQLITE_BUSY`，驱动的默认只等 5s（`openDatabase` 的 `busyTimeout`），真机百万行表约 4s、开 journal 更久——
// 贴着线。抬到 60s 是「够跨过最慢的一次重建，又不是无限等」。
const REBUILD_BUSY_TIMEOUT_MS = 60_000;

// 抬 SQLite 的 `busy_timeout`，返回要恢复的原值（`undefined` = 这轮不用动，也没有要恢复的）。
//
// 为什么用 `sqlitePragma` / `setSqlitePragma` 而不是自己拼 `PRAGMA`：会话级设置在 `Database` 上已经有一个口子，
// 结构对齐不该在它之外再开一个。
async function raiseBusyTimeout(database: Database): Promise<number | undefined> {
  // PostgreSQL 的等待由锁与隔离级别管，没有这条 PRAGMA。
  if (database.dialect.name !== "sqlite") return undefined;
  const current = await database.sqlitePragma("busy_timeout");
  // 读不到（宿主自造的执行面）就不动：改不回去的设置不该改。
  if (typeof current !== "number") return undefined;
  // 已经等得比我们要的更久：不改，也就没有要恢复的东西。
  if (current >= REBUILD_BUSY_TIMEOUT_MS) return undefined;
  await database.setSqlitePragma("busy_timeout", REBUILD_BUSY_TIMEOUT_MS);
  return current;
}

export interface RebuildTableOptions extends RebuildOptions {
  // 显式点名重建时的事务边界：默认不包（调用方多半已经在事务里——迁移就是这样）。
  readonly onStatement?: (statement: string) => void;
}

/**
 * 按表定义**显式点名**重建一张表（自动判那条路是 `planSchema` 的 `rebuild-table`；这条是「我知道要重建，点名它」）。
 *
 * 与自动判的分工：自动判只认「唯一约束改列」这一种能确凿判出来的形状；改列可空性、摘外键这类判定各有方言差异，
 * 交给调用方显式点名——判定留在调用方，语句生成与「两方言等价路径」留在这一层。
 *
 * 不包事务：`ensureSchema` 自己把重建段包一层；迁移本身已在事务里，调用方按自己的边界来。
 * @param database - 执行面。
 * @param table - 表定义（重建后库里的形状就等于它）。
 * @param options - `schema` / `tables` / `selectOf`（见 `RebuildOptions`）；`onStatement`：给日志面看。
 * @returns 无（语句按顺序执行完）；表不存在时抛错——重建一张不存在的表是调用方的错。
 */
export async function rebuildTable(
  database: Database,
  table: TableDef,
  options: RebuildTableOptions = {},
): Promise<void> {
  const schema = options.schema ?? database.schema;
  const shape = await database.dialect.readShape(shapeReader(database), table.name, schema);
  if (shape === undefined) {
    throw new Error(`zephyr-rdb: cannot rebuild '${table.name}': the table does not exist`);
  }
  const tables = options.tables ?? (await tableNames(database));
  const statements = rebuildStatements(database.dialect, table, shape, {
    tables,
    ...(schema === undefined ? {} : { schema }),
    ...(options.selectOf === undefined ? {} : { selectOf: options.selectOf }),
  });
  for (const statement of statements) {
    options.onStatement?.(statement);
    await database.run(fragment(statement));
  }
}

// 让库结构与表定义对齐：执行可自动修的变更，并把漂移清单一起返回。
export async function ensureSchema(
  database: Database,
  catalog: Catalog,
  options: EnsureSchemaOptions = {},
): Promise<SchemaResult> {
  // schema 是连接上的事实：配置给了就用配置的，没给就跟着连接打开时的有效 schema。
  const schema = options.schema ?? database.schema;
  const shapes = new Map<string, TableShape | undefined>();
  const reader = shapeReader(database);
  // 历史库里的外键：本层不生成、也不支持（见 `defs.ts` 的 `defineTable`），只报给人看。
  const foreignKeyDrift: SchemaDrift[] = [];
  for (const table of catalog) {
    // 一次探测就够：列 / 索引 / 外键都在 `TableShape` 里（外键是「报漂移」与「重建时摘掉」两处要用的事实）。
    const shape = await database.dialect.readShape(reader, table.name, schema);
    shapes.set(table.name, shape);
    const foreignKeys = shape?.foreignKeys ?? [];
    if (foreignKeys.length === 0) continue;
    foreignKeyDrift.push({
      table: table.name,
      kind: "foreign-key",
      fix: "manual",
      detail: `${table.name}: database declares foreign keys (${foreignKeys.join(", ")}); foreign keys are not supported — rebuild the table without them`,
    });
  }
  // 库里现有的表名（orphan 的差集基数）：在读完各表结构之后问，语句顺序与结构探测一致。
  const tables = await tableNames(database);
  const plan = planSchema(database.dialect, catalog, shapes, {
    ...options,
    ...(schema === undefined ? {} : { schema }),
    tables,
  });
  // 这一轮要整表重建才抬锁等待：没有重建就不碰这个会话级设置（否则每次打开都改一次）。
  const rebuilding = plan.changes.some((change) => change.kind === "rebuild-table");
  const previousBusyTimeout = rebuilding ? await raiseBusyTimeout(database) : undefined;
  const rebuilt = new Set<string>();
  try {
    // 整表重建是多条 DDL（删旧表在换名之前）：中途失败不能留下「旧表已删、新表没到位」，所以整段进一个事务
    //（在 `runMigrations` 的迁移锁里就是一层保存点）。其余单条 DDL 照旧各自执行。
    for (const change of plan.changes) {
      if (change.kind !== "rebuild-table") {
        options.onStatement?.(change.statement);
        await database.run(fragment(change.statement));
        continue;
      }
      rebuilt.add(change.table);
      const statements = change.statements ?? [change.statement];
      await database.transaction(async (tx) => {
        for (const statement of statements) {
          options.onStatement?.(statement);
          await tx.run(fragment(statement));
        }
      });
    }
  } finally {
    // 恢复原值：这条设置是连接级的，留着会把「以后的写都等 60s」带出这个函数。
    if (previousBusyTimeout !== undefined) {
      await database.setSqlitePragma("busy_timeout", previousBusyTimeout);
    }
  }
  return {
    statements: plan.changes.flatMap((change) => change.statements ?? [change.statement]),
    // 重建过的表：外键已经被新表的定义摘掉了（`defineTable` 生成不出 REFERENCES），再报就是假报告。
    drift: [...plan.drift, ...foreignKeyDrift.filter((entry) => !rebuilt.has(entry.table))],
  };
}

export type { TableShape };
