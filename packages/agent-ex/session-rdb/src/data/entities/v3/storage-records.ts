import { defineTable, ensureSchema, type Database, type TableHandle } from "@morlay/zephyr-rdb";

// 一个域的一张表在库里的落点：`u_<unit>_<table>`，`(key, value)` 一行，`value` 是整份 JSON 文档。
// 这里只有一个**形状**，没有固定的表清单——哪个域有几张表，取决于装进来的域自己声明了什么
// （`defineDomain` 的 `tables` → `descriptorOf` → `kv.open` 的 descriptor → 这里建表）。
//
// 形状照上游 `storage-sqlite`：同一份 DDL 在两方言上都能跑（`zephyr-rdb` 的 `createTableSql` 渲染）。

// 名字规则照上游 `UNIT_NAME_RE`：unit / table 名既是 SQL 标识符片段，也是介质上的文件片段。
// 上游用这条规则把外部名字挡在 DDL 之外；这里同一条，`zephyr-rdb` 的 `assertIdentifier` 只报
// "invalid table"，说不出是哪条规则。
const UNIT_NAME_RE = /^[a-z][a-z0-9_]*$/u;

/** 域表的物理名前缀：一个域的一张表就是 `u_<unit>_<table>`（与上游同形）。 */
export const DOMAIN_TABLE_PREFIX = "u_";

// PostgreSQL 的标识符上限是 63 字节，超长**静默截断**：两个不同域名截断后可能撞名，或建出来的表名
// 与声明对不上。SQLite 不限制，但域表形状两方言同一份，所以两方言在这里统一拒绝，不靠方言差异。
// （上游 `storage-sqlite` 同形、没有这条校验；本仓把它挡在 DDL 之前。）
const MAX_IDENTIFIER_BYTES = 63;

// 一行的形状：`key` 是记录键，`value` 是整份文档（与上游同列名）。
const RECORD_COLUMNS = {
  key: { type: "text", primaryKey: true, notNull: true },
  value: { type: "text", notNull: true },
} as const;

/**
 * 核一个 unit / table 名（上游 `UNIT_NAME_RE`）。
 * @param kind - 报错里说的是哪一段（`unit` / `table`）。
 * @param name - 待核的名字。
 */
export function assertUnitName(kind: "unit" | "table", name: string): void {
  if (!UNIT_NAME_RE.test(name)) {
    throw new Error(
      `storage ${kind} name '${name}' violates ${String(UNIT_NAME_RE)} (upstream storage name rule)`,
    );
  }
}

/**
 * 一个域表的物理名。
 * @param unit - 域名（存储的 unit）。
 * @param table - 域声明的表名。
 * @returns `u_<unit>_<table>`。
 */
export function domainTableName(unit: string, table: string): string {
  assertUnitName("unit", unit);
  assertUnitName("table", table);
  const name = `${DOMAIN_TABLE_PREFIX}${unit}_${table}`;
  const bytes = Buffer.byteLength(name, "utf8");
  if (bytes > MAX_IDENTIFIER_BYTES) {
    throw new Error(
      `storage domain table name '${name}' is ${String(bytes)} bytes, over PostgreSQL's ${String(MAX_IDENTIFIER_BYTES)}-byte identifier limit (unit '${unit}', table '${table}')`,
    );
  }
  return name;
}

/**
 * 一个域表的定义（表名按 `u_<unit>_<table>` 算，列固定 `key` / `value`）。
 * @param unit - 域名。
 * @param table - 域声明的表名。
 * @returns 表定义（挂 `table(database)` 取句柄那一份）。
 */
export function domainRecordTable(unit: string, table: string) {
  return defineTable({ name: domainTableName(unit, table), columns: { ...RECORD_COLUMNS } });
}

/** 一个域表的句柄（`database.table(domainRecordTable(...))` 的结果）。 */
export type DomainRecordHandle = TableHandle<ReturnType<typeof domainRecordTable>>;

/**
 * 建一个域表（`CREATE TABLE IF NOT EXISTS`）。
 *
 * 建表是**结构对齐**，按域声明走：谁要打开这个域，谁把它的表补齐。搬数据不在这里（见
 * `data/store/domain-storage-migration.ts`：打开路径上的启动前提迁移）。
 * @param database - 执行面（事务内就是 scoped 实例）。
 * @param unit - 域名。
 * @param table - 域声明的表名。
 */
export async function ensureDomainTable(
  database: Database,
  unit: string,
  table: string,
): Promise<void> {
  // 建表就是结构对齐：`ensureSchema` 按定义算（缺表建表、缺列补列、缺索引补索引），域表和核心表走同一条路——
  // 以后域表加一列，不必再补一份「域表专用的 DDL」。
  await ensureSchema(database, [domainRecordTable(unit, table)]);
}

/**
 * 这个表名是不是某个**已声明的域**的表（`u_<unit>_<table>`）。
 *
 * 判据是「前缀 + `units` 里真有这个 unit」，不是只看 `u_` 前缀：没有 unit 行的 `u_*` 表是别人手工建的，
 * 照旧算结构漂移（打开库时要人决定）。域表是打开域时按声明建的，不算漂移。
 * @param name - 库里的表名。
 * @param units - 介质上已声明过的域名（`units` 表的那些行）。
 * @returns 是某个已声明域的表为 `true`。
 */
export function isDomainTableName(name: string, units: readonly string[]): boolean {
  return units.some((unit) => {
    const prefix = `${DOMAIN_TABLE_PREFIX}${unit}_`;
    return name.startsWith(prefix) && name.length > prefix.length;
  });
}
