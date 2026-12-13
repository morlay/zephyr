// 旧域存储形状 → `units` / `unit_globals` / `u_<unit>_<table>` / `u_session_projcache_sessions` 的搬迁。
//
// **在打开路径上**（启动前提）：storage 域第一次 open 就要读新形状，搬晚了域数据不可见、workspace
// 的启动校验还会直接拒绝启动。它只碰域记录（与会话日志行数无关），留在打开路径上不会因为库大而卡住。
// 其余的搬移（回合 / 旧 fork / 去外键 / 附件索引）同样在打开路径上一条接一条跑完——读路径假定
// 派生数据已经是最终形状；这里只是其中最早的一条。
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
    f_domain: { type: "text", notNull: true },
    f_table: { type: "text", notNull: true },
    f_key: { type: "text", notNull: true },
    f_value: { type: "text", notNull: true },
  },
  uniques: { record: { columns: ["f_domain", "f_table", "f_key"] } },
});

const legacyUnits = defineTable({
  name: "t_storage_units",
  columns: {
    f_name: { type: "text", primaryKey: true },
    f_version: { type: "integer", notNull: true },
  },
});

const legacyProjcache = defineTable({
  name: "t_session_projcache_row",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    f_session_id: { type: "text", notNull: true },
    f_key: { type: "text", notNull: true },
    f_ver: { type: "integer", notNull: true },
    f_seq: { type: "integer", notNull: true },
    f_val: { type: "text", notNull: true },
  },
  uniques: { projection: { columns: ["f_session_id", "f_key"] } },
});

export const legacyDomainTables = [legacyRecords, legacyUnits, legacyProjcache] as const;

/**
 * 把旧形状的域存储搬进新形状（幂等，可重跑）。
 *
 * 没有旧表时返回 `false`（不记账）：旧表只可能来自旧版本，等它真的出现再搬——打开路径上这一项只是
 * 一次 `objectNames`，不记账比「空跑一次就宣布搬完」更安全（也免得账本把后来的升级挡在门外）。
 * @param database - 迁移事务的执行面。
 * @returns 是否搬过（`false` 时不记账，下次打开再试）。
 */
export async function moveDomainStorage(database: Database): Promise<boolean> {
  const objects = new Set(await database.objectNames());
  if (!legacyDomainTables.some((table) => objects.has(table.name))) return false;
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
    if (row.domain === null || row.table === null || row.key === null || row.value === null)
      continue;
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
