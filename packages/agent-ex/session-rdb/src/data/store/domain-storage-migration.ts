// 旧域存储形状 → `units` / `unit_globals` / `u_<unit>_<table>` / `u_session_projcache_sessions` 的搬迁。
//
// **不在打开路径上**：这是 `offline: true` 的迁移，只由「数据整理」（`sessionAdmin/organize`）触发；
// 打开库只做结构对齐，另加一条「有离线迁移还没跑」的 warn 指路。
//
// 幂等口径：每一条都是「旧里有的、新里没有的才补」（`INSERT … ON CONFLICT DO NOTHING`），所以重跑安全；
// 也因此**不会**用旧值盖掉新版已经写进去的记录。
import { defineTable, type Database } from "@morlay/zephyr-rdb";
import { storageUnits, unitGlobals } from "../entities/index.ts";
import {
  PROJCACHE_DOMAIN,
  PROJCACHE_TABLE,
  PROJCACHE_VERSION,
} from "../entities/v3/session-projcache-rows.ts";
import { domainRecordTable, ensureDomainTable } from "../entities/v3/storage-records.ts";

// 旧表只用于读：它们的 DDL 由旧版本的 catalog 建出来，这一版不再定义（删旧表是 M6 的事）。
const legacyRecords = defineTable({
  name: "t_storage_records",
  columns: {
    f_domain: { type: "text" },
    f_table: { type: "text" },
    f_key: { type: "text" },
    f_value: { type: "text" },
  },
});

const legacyUnits = defineTable({
  name: "t_storage_units",
  columns: {
    f_name: { type: "text" },
    f_version: { type: "integer" },
  },
});

const legacyProjcache = defineTable({
  name: "t_session_projcache_row",
  columns: {
    f_session_id: { type: "text" },
    f_key: { type: "text" },
    f_ver: { type: "integer" },
    f_seq: { type: "integer" },
    f_val: { type: "text" },
  },
});

const LEGACY_TABLES = [legacyRecords.name, legacyUnits.name, legacyProjcache.name] as const;

/**
 * 把旧形状的域存储搬进新形状（幂等，可重跑）。
 *
 * 没有旧表时也记账（返回 `true`，由迁移账本记下）——否则每次打开都会提示一条永远跑不完的待办；
 * 旧表只可能来自旧版本，那一版升级后已经写不回来了。
 * @param database - 迁移事务的执行面。
 * @returns 是否算这次迁移已完成（迁移账本据此记账）。
 */
export async function moveDomainStorage(database: Database): Promise<boolean> {
  const objects = new Set(await database.objectNames());
  if (!LEGACY_TABLES.some((name) => objects.has(name))) return true;
  if (objects.has(legacyUnits.name)) await moveUnits(database);
  if (objects.has(legacyRecords.name)) await moveRecords(database);
  if (objects.has(legacyProjcache.name)) await moveProjcache(database);
  return true;
}

// 版本戳：旧的一行一个域，新表同形（`insertIgnore` 只补缺，不覆盖新版已经盖上的）。
async function moveUnits(database: Database): Promise<void> {
  const source = database.table(legacyUnits);
  const target = storageUnits.table(database);
  for await (const row of source.select({
    name: source.f_name,
    version: source.f_version,
  })) {
    if (row.name === null || row.version === null) continue;
    await target.insertIgnore({ name: row.name, version: row.version }, ["name"]);
  }
}

// 域记录：global 那几行（`f_table = ''`）进 `unit_globals`，其余按 `(domain, table)` 进各自的 `u_*`。
// 先把旧行读进内存再建表 —— SQLite 不允许在流式读的语句跑到一半时改结构。
async function moveRecords(database: Database): Promise<void> {
  const source = database.table(legacyRecords);
  const globals: Array<{ unit: string; value: string }> = [];
  const records: Array<{ domain: string; table: string; key: string; value: string }> = [];
  for await (const row of source.select({
    domain: source.f_domain,
    table: source.f_table,
    key: source.f_key,
    value: source.f_value,
  })) {
    if (row.domain === null || row.table === null || row.key === null || row.value === null) continue;
    const domain = row.domain;
    const table = row.table;
    if (table === "") globals.push({ unit: domain, value: row.value });
    else records.push({ domain, table, key: row.key, value: row.value });
  }

  const globalTable = unitGlobals.table(database);
  for (const row of globals) {
    await globalTable.insertIgnore({ unit: row.unit, value: row.value }, ["unit"]);
  }

  const ensured = new Set<string>();
  for (const row of records) {
    const name = `${row.domain}\u0000${row.table}`;
    if (!ensured.has(name)) {
      await ensureDomainTable(database, row.domain, row.table);
      ensured.add(name);
    }
    const handle = database.table(domainRecordTable(row.domain, row.table));
    await handle.insertIgnore({ key: row.key, value: row.value }, ["key"]);
  }
}

// 投影检查点：旧表是「一个会话的每个投影键一行」，新形状是「一个会话一条记录」。
// 同样先读进内存、再建表、再写。
async function moveProjcache(database: Database): Promise<void> {
  const source = database.table(legacyProjcache);
  const docs = new Map<string, Record<string, { ver: number; seq: number; val: unknown }>>();
  for await (const row of source.select({
    sessionId: source.f_session_id,
    key: source.f_key,
    ver: source.f_ver,
    seq: source.f_seq,
    val: source.f_val,
  })) {
    if (row.sessionId === null || row.key === null || row.val === null) continue;
    const sessionId = row.sessionId;
    const rows = docs.get(sessionId) ?? {};
    rows[row.key] = {
      ver: row.ver ?? 0,
      seq: row.seq ?? -1,
      val: JSON.parse(row.val),
    };
    docs.set(sessionId, rows);
  }
  if (docs.size === 0) return;

  await ensureDomainTable(database, PROJCACHE_DOMAIN, PROJCACHE_TABLE);
  const handle = database.table(domainRecordTable(PROJCACHE_DOMAIN, PROJCACHE_TABLE));
  for (const [sessionId, rows] of docs) {
    await handle.insertIgnore({ key: sessionId, value: JSON.stringify(rows) }, ["key"]);
  }
  await storageUnits
    .table(database)
    .insertIgnore({ name: PROJCACHE_DOMAIN, version: PROJCACHE_VERSION }, ["name"]);
}
