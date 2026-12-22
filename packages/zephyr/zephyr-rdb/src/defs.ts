import type { TableHandle } from "./table/handle.ts";
import type { Database } from "./database/types.ts";
// 表定义就是数据库结构的唯一来源：DDL、启动迁移、类型化的表句柄都从它算出来，
// 所以再加一张表 / 一列时不需要另写迁移 SQL，也不需要在 sqlite 与 postgres 各写一遍。

// 列类型：只保留跨方言能一一映射的那几种（`json` 在 SQLite 存 TEXT、PostgreSQL 用 JSONB）。
// `blob` 是唯一的二进制列：SQLite 存 `BLOB`、PostgreSQL 存 `BYTEA`，读写类型都是 `Uint8Array`。
// 它的用途是**把大块字节放到堆外**（例如会话的 `f_data`），不是给业务当文本用。
export type ColumnTypeName = "serial" | "integer" | "bigint" | "text" | "boolean" | "json" | "blob";

// 文本列的排序规则（比较口径）：
// - `code-point`：按码点序比较——PostgreSQL 写 `COLLATE "C"`（默认 collation 下中文等非 ASCII 的顺序不保证
//   前缀是一个连续区间，范围比较读不出「以 x 开头」），SQLite 默认 BINARY 就是码点序。范围比较（前缀查询）
//   只有在码点序下才两方言成立，所以前缀列要声明它，不要在查询里分方言写 LIKE。
export type ColumnCollation = "code-point";

// 一列的定义。
export interface ColumnDef {
  type: ColumnTypeName;
  notNull?: boolean;
  // 只有 `text` 列能声明排序规则（`defineTable` 校验）。
  collate?: ColumnCollation;
  // 单列主键；复合主键写在表级的 `primaryKey` 上。
  primaryKey?: boolean;
  default?: string | number;
  unique?: boolean;
  // 受检 text：只允许这些取值（DDL 上是 CHECK 约束，写入时构造期校验，读回来是 string）。
  values?: readonly string[];
  // 没有 `references`：**这张层不提供外键**（见 `defineTable` 的拒绝与 `database/sqlite.ts` 的 PRAGMA）。
  // 引用完整性是各域写路径的事：什么时候删、删谁、孤儿谁收，都要有能说清的地方，而不是库里一个级联。
}

// 表级约束与索引。
export interface CheckDef {
  expression: string;
}

export interface UniqueDef {
  columns: string[];
}

export interface IndexDef {
  // 普通索引：索引的列（按顺序）。与 `expression` 二选一（`defineTable` 校验）。
  columns?: readonly string[];
  // 表达式索引：`CREATE INDEX … ON t (<expression>)`，如 `lower(f_title)`。与 `columns` 二选一；
  // 表达式原样进 DDL（不引号化），两方言读回后按「去掉引号与空白」的规范文本比对。
  expression?: string;
  // 部分索引的条件（`CREATE INDEX … WHERE <where>`，两方言都支持）；给了它只索引满足条件的行。
  where?: string;
}

// 一张表的完整定义。
export interface TableDef {
  name: string;
  columns: Record<string, ColumnDef>;
  // 复合主键（按顺序）；单列主键用列上的 `primaryKey`。
  primaryKey?: readonly string[];
  checks?: Record<string, CheckDef>;
  uniques?: Record<string, UniqueDef>;
  indexes?: Record<string, IndexDef>;
}

// 一组表定义（一个库的结构）。
export type Catalog = readonly TableDef[];

// `defineTable` 的返回值：表定义 + 操作钩子（`users.table(database)` 直接拿句柄）。
export type Table<T extends TableDef> = T & {
  table(database: Database): TableHandle<T>;
};

// 声明一张表（形状原样保留，另挂一个取句柄的钩子）。
export function defineTable<const T extends TableDef>(def: T): Table<T> {
  if (!/^[a-z][a-z0-9_]*$/u.test(def.name)) {
    throw new Error(`zephyr-rdb: table name '${def.name}' must match [a-z][a-z0-9_]*`);
  }
  const names = Object.keys(def.columns);
  if (names.length === 0) throw new Error(`zephyr-rdb: table '${def.name}' declares no columns`);
  for (const name of names) {
    if (!/^[a-z][a-z0-9_]*$/u.test(name)) {
      throw new Error(
        `zephyr-rdb: table '${def.name}' column '${name}' must match [a-z][a-z0-9_]*`,
      );
    }
    const column = def.columns[name]!;
    if (column.collate !== undefined && column.type !== "text") {
      throw new Error(
        `zephyr-rdb: column '${def.name}.${name}' declares a collation on a ${column.type} column; only text can be ordered`,
      );
    }
    if (column.values !== undefined && column.type !== "text") {
      throw new Error(
        `zephyr-rdb: column '${def.name}.${name}' declares values on a ${column.type} column; only text can be enumerated`,
      );
    }
    if (column.values !== undefined && column.values.length === 0) {
      throw new Error(`zephyr-rdb: column '${def.name}.${name}' declares an empty values list`);
    }
    // 外键在本层**不支持**（类型里已经没有这一位，这里拦住绕过类型的调用）：
    // 引用完整性归各域的写路径维护——库级联会把「谁负责删」藏进 DDL，改起来要动 schema。
    if ("references" in column) {
      throw new Error(
        `zephyr-rdb: column '${def.name}.${name}' declares references; foreign keys are not supported (own the integrity in the writing path)`,
      );
    }
  }
  for (const [name, index] of Object.entries(def.indexes ?? {})) {
    const hasColumns = index.columns !== undefined;
    const hasExpression = index.expression !== undefined;
    if (hasColumns === hasExpression) {
      throw new Error(
        `zephyr-rdb: table '${def.name}' index '${name}' must declare exactly one of columns or expression`,
      );
    }
    if (hasColumns && index.columns!.length === 0) {
      throw new Error(
        `zephyr-rdb: table '${def.name}' index '${name}' declares an empty columns list`,
      );
    }
    if (hasExpression && index.expression!.trim() === "") {
      throw new Error(
        `zephyr-rdb: table '${def.name}' index '${name}' declares an empty expression`,
      );
    }
  }
  // 定义即操作钩子：`users.table(db)` 等价于 `db.table(users)`，业务侧不需要记两套写法。
  // `Database.table` 的泛型按**传进来的定义**推（`table<T extends TableDef>(definition: T)`），
  // 所以这里不需要断言：`def` 就是 `T`，句柄自然是 `TableHandle<T>`。
  const table: Table<T> = {
    ...def,
    table: (database: Database): TableHandle<T> => database.table(def),
  };
  return table;
}

// 声明一组表。
export function defineCatalog<const T extends readonly TableDef[]>(tables: T): T {
  for (const table of tables) defineTable(table);
  return tables;
}
