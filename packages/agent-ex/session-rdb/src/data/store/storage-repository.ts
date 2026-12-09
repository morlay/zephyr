import {
  SessionId,
  SessionLogOffset,
  SessionSeq,
} from "@morlay/dsh-session/contract";
import type { SessionSeqCursor } from "@morlay/dsh-session/contract";
import type {
  CheckpointIdentity,
  DomainRecord,
  ProjectionCheckpoint,
  ProjectionCheckpointRow,
  StorageRepository,
  StorageRepositoryHost,
  StoredProjcacheEntry,
  WorkspaceIndexEntry,
} from "@morlay/session-rdb/contract";
import { E } from "@morlay/zephyr-rdb";
import { recordView } from "../record.ts";
import { sessions, storageUnits, unitGlobals } from "../entities/index.ts";
import {
  PROJCACHE_DOMAIN,
  PROJCACHE_TABLE,
} from "../entities/v3/session-projcache-rows.ts";
import {
  domainTableName,
  domainRecordTable,
  ensureDomainTable,
  type DomainRecordHandle,
} from "../entities/v3/storage-records.ts";
import { syncWorkspaceSessionFlags } from "./workspace-documents.ts";

const WORKSPACE_DOMAIN = "workspace";
const WORKSPACE_TABLE = "workspaces";

// workspace 文档里的 id 列表：只留字符串（文档是别人写的 JSON，非字符串不是 id）。
function isSessionIdText(value: unknown): value is string {
  return typeof value === "string";
}

function asSessionIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(isSessionIdText) : [];
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function identityOfSession(row: {
  fVersion: number;
  fCreatedAt: number;
  fCwd: string | null;
  fSeedLength: number | null;
}): CheckpointIdentity {
  return {
    formatVersion: row.fVersion,
    createdAt: row.fCreatedAt,
    ...(row.fCwd === null ? {} : { cwd: row.fCwd }),
    isSeeded: row.fSeedLength !== null,
    ...(row.fSeedLength === null ? {} : { inheritedEventCount: SessionLogOffset(row.fSeedLength) }),
  };
}

function seqCursor(seq: number): SessionSeqCursor {
  return seq === -1 ? -1 : SessionSeq(seq);
}

// 一条检查点记录（`u_session_projcache_sessions` 的 value）解回「键 → 行」：
// `seq` 在库里是普通整数，读回来还原成水位类型（`-1` 仍是「还没落过行」的哨兵）。
function checkpointOf(text: string): ProjectionCheckpoint {
  const rows: Record<string, ProjectionCheckpointRow> = {};
  for (const [key, raw] of Object.entries(recordView(JSON.parse(text)) ?? {})) {
    const row = recordView(raw);
    const ver = row?.["ver"];
    const seq = row?.["seq"];
    if (typeof ver !== "number" || typeof seq !== "number") continue;
    rows[key] = { ver, seq: seqCursor(seq), val: row?.["val"] };
  }
  return rows;
}

export function createStorageRepository(host: StorageRepositoryHost): StorageRepository {
  const database = host.database;
  const units = storageUnits.table(database);
  const globals = unitGlobals.table(database);
  const sessionRows = sessions.table(database);

  // 域表的句柄按物理名缓存；`created` 记的是「本进程建过这张表」，把 DDL 收敛到每张表一次。
  const handles = new Map<string, DomainRecordHandle>();
  const created = new Set<string>();

  function handleOf(unit: string, table: string): DomainRecordHandle {
    const name = domainTableName(unit, table);
    const existing = handles.get(name);
    if (existing !== undefined) return existing;
    const handle = database.table(domainRecordTable(unit, table));
    handles.set(name, handle);
    return handle;
  }

  // 写：补齐这张表再写，两者同一个事务——回滚掉的那次建表不能算「建过」，否则下一次写会撞
  // `no such table`。
  async function writeTo<T>(
    unit: string,
    table: string,
    fn: (handle: DomainRecordHandle) => Promise<T>,
  ): Promise<T> {
    const name = domainTableName(unit, table);
    const already = created.has(name);
    try {
      const result = await host.writeAtomically(async (db) => {
        if (!created.has(name)) await ensureDomainTable(db, unit, table);
        return await fn(handleOf(unit, table));
      });
      created.add(name);
      return result;
    } catch (error) {
      if (!already) created.delete(name);
      throw error;
    }
  }

  // 读：域表只在该域被声明过之后存在，空库第一次读不该是 `no such table`。
  async function readFrom<T>(
    unit: string,
    table: string,
    fn: (handle: DomainRecordHandle) => Promise<T>,
  ): Promise<T> {
    const name = domainTableName(unit, table);
    if (!created.has(name)) {
      await ensureDomainTable(database, unit, table);
      created.add(name);
    }
    return await fn(handleOf(unit, table));
  }

  /** 读一个域的 global（`unit_globals` 那一行）；没有就返回 `null`（域层据此用 initial）。 */
  async function readGlobal(domain: string): Promise<unknown> {
    for await (const row of globals
      .select({ value: globals.column("value") })
      .where(E.eq(globals.column("unit"), domain))) {
      return JSON.parse(row.value);
    }
    return null;
  }

  async function deleteRecords(unit: string, table: string, keys: readonly string[]): Promise<void> {
    if (keys.length === 0) return;
    const unique = [...new Set(keys)];
    await writeTo(unit, table, async (handle) => {
      await handle.delete(E.inList(handle.column("key"), unique));
    });
  }

  return {
    async readUnitVersion(name: string): Promise<number | undefined> {
      for await (const row of units
        .select({ version: units.column("version") })
        .where(E.eq(units.column("name"), name))) {
        return row.version;
      }
      return undefined;
    },

    async insertUnitVersion(name: string, version: number): Promise<void> {
      await host.writeAtomically(async () => {
        await units.insertIgnore({ name, version }, ["name"]);
      });
    },

    async ensureDomainTables(domain: string, tables: readonly string[]): Promise<void> {
      for (const table of tables) {
        const name = domainTableName(domain, table);
        if (created.has(name)) continue;
        await ensureDomainTable(database, domain, table);
        created.add(name);
      }
    },

    async listDomainRecords(domain: string, tables: readonly string[]): Promise<DomainRecord[]> {
      const result: DomainRecord[] = [];
      for (const table of tables) {
        await readFrom(domain, table, async (handle) => {
          for await (const row of handle.select({
            key: handle.column("key"),
            value: handle.column("value"),
          })) {
            result.push({ table, key: row.key, value: JSON.parse(row.value) });
          }
        });
      }
      return result;
    },

    async readDomainGlobal(domain: string): Promise<unknown> {
      return await readGlobal(domain);
    },

    async putDomainRecord(
      domain: string,
      table: string,
      key: string,
      value: unknown,
    ): Promise<void> {
      const text = JSON.stringify(value);
      await writeTo(domain, table, async (handle) => {
        await handle.upsert({ key, value: text }, ["key"], ["value"]);
      });
    },

    async deleteDomainRecord(domain: string, table: string, key: string): Promise<void> {
      await deleteRecords(domain, table, [key]);
    },

    async deleteDomainRecords(
      domain: string,
      table: string,
      keys: readonly string[],
    ): Promise<void> {
      await deleteRecords(domain, table, keys);
    },

    async writeDomainGlobal(domain: string, value: unknown): Promise<void> {
      const text = JSON.stringify(value);
      await host.writeAtomically(async () => {
        await globals.upsert({ unit: domain, value: text }, ["unit"], ["value"]);
        // workspace 的归档 / 钉住仍是会话行上的标记（列表与删除都按会话查），由这里写穿。
        if (domain === WORKSPACE_DOMAIN) {
          await syncWorkspaceSessionFlags(host.database, value);
        }
      });
    },

    async listWorkspaceIndex(): Promise<WorkspaceIndexEntry[]> {
      const rows: Array<{ id: string; record: Record<string, unknown> }> = [];
      await readFrom(WORKSPACE_DOMAIN, WORKSPACE_TABLE, async (handle) => {
        for await (const row of handle.select({
          key: handle.column("key"),
          value: handle.column("value"),
        })) {
          const record = recordView(JSON.parse(row.value));
          if (record === undefined) {
            throw new Error(`session-rdb: workspace 文档 '${row.key}' 不是一份记录`);
          }
          rows.push({ id: row.key, record });
        }
      });
      const state = recordView(await readGlobal(WORKSPACE_DOMAIN));
      const workspaceIds = state?.["workspaceIds"];
      const order = new Map<string, number>(
        (Array.isArray(workspaceIds) ? workspaceIds : []).map((id, position) => [
          String(id),
          position,
        ]),
      );
      return rows
        .sort(
          (left, right) =>
            (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
            (order.get(right.id) ?? Number.MAX_SAFE_INTEGER),
        )
        .map(({ id, record }) => ({
          id,
          title: asText(record["title"]),
          sessionIds: asSessionIds(record["sessionIds"]),
        }));
    },

    async loadProjcache(): Promise<StoredProjcacheEntry[]> {
      const entries = new Map<string, StoredProjcacheEntry>();
      for await (const row of sessionRows.select({
        sessionId: sessionRows.f_session_id,
        version: sessionRows.f_version,
        createdAt: sessionRows.f_created_at,
        cwd: sessionRows.f_cwd,
        seedLength: sessionRows.f_seed_length,
        title: sessionRows.f_title,
        titleSeq: sessionRows.f_title_seq,
      })) {
        entries.set(row.sessionId, {
          sessionId: SessionId(row.sessionId),
          identity: identityOfSession({
            fVersion: row.version,
            // `f_created_at` 是 bigint（读回 BigInt）：投影身份的 createdAt 用 number。
            fCreatedAt: Number(row.createdAt),
            fCwd: row.cwd,
            fSeedLength: row.seedLength,
          }),
          rows: {},
          ...(typeof row.title === "string" && typeof row.titleSeq === "number"
            ? { title: { title: row.title, seq: row.titleSeq } }
            : {}),
        });
      }
      // 空库没有可读的检查点：一次读都不发（共用同一个库文件的并发实例不该在装配期抢写锁）。
      if (entries.size === 0) return [];
      await readFrom(PROJCACHE_DOMAIN, PROJCACHE_TABLE, async (handle) => {
        for await (const row of handle.select({
          key: handle.column("key"),
          value: handle.column("value"),
        })) {
          const entry = entries.get(row.key);
          if (entry === undefined) continue;
          entry.rows = checkpointOf(row.value);
        }
      });
      return [...entries.values()].filter((entry) => Object.keys(entry.rows).length > 0);
    },

    async readSessionTitle(sessionId: string): Promise<{ title: string; seq: number } | undefined> {
      for await (const row of sessionRows
        .select({ title: sessionRows.f_title, seq: sessionRows.f_title_seq })
        .where(E.eq(sessionRows.f_session_id, sessionId))) {
        return row.title === null || row.seq === null
          ? undefined
          : { title: row.title, seq: row.seq };
      }
      return undefined;
    },

    async putProjcache(sessionId: string, rows: ProjectionCheckpoint): Promise<void> {
      const text = JSON.stringify(rows);
      await writeTo(PROJCACHE_DOMAIN, PROJCACHE_TABLE, async (handle) => {
        await handle.upsert({ key: sessionId, value: text }, ["key"], ["value"]);
      });
    },

    async patchProjcache(
      sessionId: string,
      changed: ProjectionCheckpoint,
      removedKeys: readonly string[],
    ): Promise<void> {
      const touched = [...Object.keys(changed), ...removedKeys];
      if (touched.length === 0) return;
      await writeTo(PROJCACHE_DOMAIN, PROJCACHE_TABLE, async (handle) => {
        // 一条记录就是整份检查点：读回介质里那份（调用方的镜像可能是旧的），合并后整条写回。
        const merged: Record<string, ProjectionCheckpointRow> = {};
        for await (const row of handle
          .select({ value: handle.column("value") })
          .where(E.eq(handle.column("key"), sessionId))) {
          Object.assign(merged, checkpointOf(row.value));
        }
        Object.assign(merged, changed);
        for (const key of removedKeys) delete merged[key];
        if (Object.keys(merged).length === 0) {
          await handle.delete(E.eq(handle.column("key"), sessionId));
          return;
        }
        await handle.upsert({ key: sessionId, value: JSON.stringify(merged) }, ["key"], ["value"]);
      });
    },

    async pruneStaleProjcache(): Promise<number> {
      // 水位早于已落库日志的快照：会话已有落库日志（head ≥ 0），而这份检查点里还有 `seq < 0` 的行。
      const heads = new Set<string>();
      for await (const row of sessionRows
        .select({ id: sessionRows.f_session_id })
        .where(E.gte(sessionRows.f_head_sequence, 0))) {
        heads.add(row.id);
      }
      if (heads.size === 0) return 0;
      const stale: string[] = [];
      await readFrom(PROJCACHE_DOMAIN, PROJCACHE_TABLE, async (handle) => {
        for await (const row of handle.select({
          key: handle.column("key"),
          value: handle.column("value"),
        })) {
          if (!heads.has(row.key)) continue;
          const rows = checkpointOf(row.value);
          if (Object.values(rows).some((entry) => (entry.seq as number) < 0)) stale.push(row.key);
        }
      });
      await deleteRecords(PROJCACHE_DOMAIN, PROJCACHE_TABLE, stale);
      return stale.length;
    },
  };
}
