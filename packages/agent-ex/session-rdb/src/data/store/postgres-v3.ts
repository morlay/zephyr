import {
  defineTable,
  fingerprintHex,
  fragment,
  schemaMigrations,
  shapeReader,
  type Database,
  type StoredIdentity,
  type TableDef,
  type TableShape,
} from "@morlay/zephyr-rdb";
import {
  events,
  eventUsage,
  persistenceState,
  sessionCounts,
  sessionEvents,
  sessions,
  sessionUsage,
} from "../entities/index.ts";
import { SessionStoreError } from "../errors.ts";
import {
  LEGACY_SESSION_PERSISTENCE_SQLITE_APPLICATION_ID,
  READABLE_SCHEMA_VERSIONS,
  SESSION_LIBRARY_NAME,
} from "../version.ts";
import { legacyDomainTables } from "./domain-storage-migration.ts";
import {
  LEGACY_DOMAIN_MIGRATION,
  legacyOptionalTables,
  legacyWorkspaceTables,
} from "./migrations.ts";

// readIdentity 把非身份注释也读成 undefined，且只取前两个字段。收尾会覆盖整个 COMMENT，
// 所以只读一次原文，和可读版本的完整身份逐一比较，不把损坏的标记当作「未标记」。
export async function readPostgresSessionIdentity(
  database: Database,
): Promise<StoredIdentity | undefined> {
  const schema = database.schema ?? "public";
  const [row] = await database.read<{ comment: string | null }>(
    fragment(
      "SELECT pg_catalog.obj_description(oid, 'pg_namespace') AS comment FROM pg_catalog.pg_namespace WHERE nspname = ?",
      [schema],
    ),
  );
  const comment = row?.comment;
  if (comment === null || (schema === "public" && comment === "standard public schema"))
    return undefined;
  const fingerprint = fingerprintHex(SESSION_LIBRARY_NAME);
  for (const version of READABLE_SCHEMA_VERSIONS) {
    if (comment === "zephyr-rdb:" + fingerprint + ":" + String(version))
      return { fingerprint, version };
  }
  throw new SessionStoreError(
    "SESSION_STORAGE_INCOMPATIBLE",
    "session database has an incompatible schema comment, library identity or version",
  );
}

const schemaMeta = defineTable({
  name: "t_schema_meta",
  columns: {
    f_key: { type: "text", primaryKey: true, notNull: true },
    f_value: { type: "text", notNull: true },
  },
});

// 0.1.13 的会话表与桥表还没有软删和压缩段，桥接位置是二元唯一键。
const { f_deleted_at: _deleted, ...sessionColumns } = sessions.columns;
const { f_deleted_at: _removed, f_segment_id: _segment, ...linkColumns } = sessionEvents.columns;
const v3Tables: readonly TableDef[] = [
  persistenceState,
  schemaMeta,
  schemaMigrations,
  { name: sessions.name, columns: { ...sessionColumns, f_parent_session: { type: "text" } } },
  events,
  {
    name: sessionEvents.name,
    columns: linkColumns,
    uniques: { uq_session_events_session_sequence: { columns: ["f_session_id", "f_sequence"] } },
  },
  eventUsage,
  sessionUsage,
  sessionCounts,
  ...legacyDomainTables,
];

function matchesTable(table: TableDef, shape: TableShape | undefined): boolean {
  const columns = shape?.columnShapes;
  if (columns === undefined || columns.size !== Object.keys(table.columns).length) return false;
  // 桥表二元键迁移成三元键时，结构对齐能重建表内约束，但只能替换同名的独立索引。
  const indexes = shape?.indexShapes;
  if (indexes === undefined) return false;
  if (table.name === sessionEvents.name) {
    for (const [name, index] of indexes) {
      if (index.unique && index.origin === "index" && !Object.hasOwn(sessionEvents.uniques, name))
        return false;
    }
  }
  const keys = [...indexes.values()].filter((index) => index.unique);
  const unique = (names: readonly string[], primary = false) =>
    keys.some(
      (index) =>
        (index.origin === "primary-key") === primary &&
        index.columns.length === names.length &&
        names.every((name, i) => index.columns[i] === name),
    );
  // 旧域表的读投影允许空值以兼容其他历史库；0.1.13 的这三张表实际全列非空。
  const domain = legacyDomainTables.some((item) => item.name === table.name);
  for (const [name, column] of Object.entries(table.columns)) {
    const actual = columns.get(name);
    if (actual?.type !== (column.type === "serial" ? "integer" : column.type)) return false;
    const required =
      domain || column.notNull === true || column.primaryKey === true || column.unique === true;
    if (required && !actual.notNull) return false;
    if (column.type === "serial" && actual.defaultValue?.startsWith("nextval(") !== true)
      return false;
    if (
      (column.primaryKey === true || column.unique === true) &&
      !unique([name], column.primaryKey)
    )
      return false;
  }
  return Object.values(table.uniques ?? {}).every((key) => unique(key.columns));
}

// 只读打开事务里的目标 schema。视图、分区表、外表不能冒充旧表；也不能因权限过滤而漏看混入的表。
export async function unmarkedPostgresSchema(
  database: Database,
): Promise<"empty" | "v3" | "unknown"> {
  // readShape 只返回索引列；部分、表达式或无效的唯一索引不能当作整表的唯一键。
  const objects = await database.read<{ name: string; valid: boolean }>(
    fragment(
      `SELECT c.relname AS name, c.relkind = 'r' AND NOT EXISTS (
         SELECT 1 FROM pg_catalog.pg_index i WHERE i.indrelid = c.oid AND i.indisunique
           AND (NOT i.indisvalid OR i.indpred IS NOT NULL OR i.indexprs IS NOT NULL OR i.indnatts <> i.indnkeyatts)
       ) AS valid
       FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = ? AND c.relkind NOT IN ('i', 'I', 'S')`,
      [database.schema ?? "public"],
    ),
  );
  if (objects.length === 0) return "empty";
  const names = new Set(objects.map((object) => object.name));
  // 旧语义表的搬迁以工作区为入口，缺了入口会跳过搬运却在收尾时删掉附表。
  const hasWorkspace = legacyWorkspaceTables.every((table) => names.has(table.name));
  const tables = hasWorkspace
    ? [
        ...v3Tables,
        ...legacyWorkspaceTables,
        ...legacyOptionalTables.filter((table) => names.has(table.name)),
      ]
    : v3Tables;
  if (objects.some((object) => !object.valid) || names.size !== tables.length) return "unknown";
  const reader = shapeReader(database);
  for (const table of tables) {
    if (!names.has(table.name)) return "unknown";
    const shape = await database.dialect.readShape(reader, table.name, database.schema);
    if (!matchesTable(table, shape)) return "unknown";
  }

  // 旧打开事务一定落了 store id。账本不能预先标记后来的迁移（尤其是写版本的收尾）。
  const state = persistenceState.table(database);
  let found = false;
  for await (const row of state.select({ id: state.f_store_id, key: state.f_singleton }).limit(2)) {
    if (row.key !== 1 || row.id.trim().length === 0) return "unknown";
    found = true;
  }
  if (!found) return "unknown";
  const ledger = schemaMigrations.table(database);
  for await (const row of ledger.select({ id: ledger.f_id }).limit(2)) {
    if (!hasWorkspace || row.id !== LEGACY_DOMAIN_MIGRATION) return "unknown";
  }

  // v3 不再写 t_schema_meta。由 v2 经 Drizzle 升级的库会留下旧版本号与 DSHP，
  // 它们不能证明结构版本，只有上面确认了 v3 表定义才允许这种残留。
  const meta = schemaMeta.table(database);
  const entries = new Map<string, string>();
  for await (const row of meta.select({ key: meta.f_key, value: meta.f_value }).limit(3)) {
    entries.set(row.key, row.value);
  }
  if (entries.size === 0) return "v3";
  const version = entries.get("schema_version");
  return entries.size === 2 &&
    (version === "2" || version === "3") &&
    entries.get("application_id") === String(LEGACY_SESSION_PERSISTENCE_SQLITE_APPLICATION_ID)
    ? "v3"
    : "unknown";
}
