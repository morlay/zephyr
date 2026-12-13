import {
  defineCatalog,
  defineTable,
  readMigrationSource,
  schemaMigrations,
  type Database,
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
import { LEGACY_SESSION_PERSISTENCE_SQLITE_APPLICATION_ID } from "../version.ts";
import { legacyDomainTables } from "./domain-storage-migration.ts";
import {
  LEGACY_DOMAIN_MIGRATION,
  legacyOptionalTables,
  legacyWorkspaceState,
  legacyWorkspaceTables,
} from "./migrations.ts";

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
const v3Tables = defineCatalog([
  persistenceState,
  schemaMeta,
  schemaMigrations,
  { name: sessions.name, columns: { ...sessionColumns, f_parent_session: { type: "text" } } },
  events,
  {
    name: sessionEvents.name,
    columns: linkColumns,
    uniques: { position: { columns: ["f_session_id", "f_sequence"] } },
  },
  eventUsage,
  sessionUsage,
  sessionCounts,
  ...legacyDomainTables,
]);

// 只判会话库身份和旧迁移能消费的表组合。此时仍未认领，版本由迁移收尾写入。
export async function unmarkedSchema(database: Database): Promise<"empty" | "v3" | "unknown"> {
  const names = await readMigrationSource(database, v3Tables, [
    ...legacyWorkspaceTables,
    ...legacyOptionalTables,
  ]);
  if (!names) return "unknown";
  if (!names.size) return "empty";
  if (names.size > v3Tables.length) {
    // 旧域搬运以工作区为入口，只读取 singleton = 1；不能让附表或其他待办落入清理。
    if (!legacyWorkspaceTables.every((table) => names.has(table.name))) return "unknown";
    const workspace = database.table(legacyWorkspaceState);
    for await (const row of workspace.select({ key: workspace.f_singleton }).limit(2)) {
      if (row.key !== 1) return "unknown";
    }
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
    if (row.id !== LEGACY_DOMAIN_MIGRATION) return "unknown";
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
