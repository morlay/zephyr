// 把 `<dshHome>/storages` 这份一次性导入件（json 后端时代留下的文件树）搬进 RDB，然后**归档**。
//
// 为什么是一次性脚本而不是装配行：这是换后端时的搬运路径，源部署跑过一次就不再写 `storages/`。
// 搬完把整棵目录改名成 `storages.imported`（不是删）：介质上只剩归档，域层按「已接管」读，
// 不会把旧文件搬第二遍；版本戳盖在 `units` 上（与域自己打开的版本戳同一条路）。
//
// 文件是别人写的 JSON：字段形状一律在这里判（判不过就丢这一条 / 报错），不往下游交半份记录。
import { readFile, readdir, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { SessionId } from "@morlay/dsh-session/contract";
import type { ProjectionCheckpoint, StorageRepository } from "@morlay/session-rdb/contract";
import { isRecord, recordView } from "../data/record.ts";
import {
  PROJCACHE_COMPATIBLE_VERSIONS,
  PROJCACHE_DOMAIN,
  PROJCACHE_TABLE,
  PROJCACHE_VERSION,
} from "../data/entities/v3/session-projcache-rows.ts";
import { isProjectionCheckpoint } from "./checkpoint-shape.ts";

interface ImportedProjcache {
  sessionId: SessionId;
  rows: ProjectionCheckpoint;
}

export interface StoragesImportResult {
  workspaces: number;

  workspaceState: boolean;

  projcache: number;

  /** 归档后的目录（没有导入件时不搬，这里就是 `undefined`）。 */
  archived: string | undefined;
}

export interface StoragesImportOptions {
  dshHome: string;
}

const WORKSPACE_UNIT = "workspace";

/** workspace 文档当前的版本（写进 `units` 的就是它）。 */
const WORKSPACE_UNIT_VERSION = 2;

/** workspace 文档接受的版本集（写进 `units` 的是第一个，也是当前版本）。 */
export const WORKSPACE_UNIT_VERSIONS: ReadonlySet<number> = new Set([WORKSPACE_UNIT_VERSION]);

/** 投影检查点文档接受的版本集（`7` 是当前版本，`3`–`6` 是历史形状）。 */
export const PROJCACHE_UNIT_VERSIONS: ReadonlySet<number> = new Set([
  PROJCACHE_VERSION,
  ...PROJCACHE_COMPATIBLE_VERSIONS,
]);

/** 导入件的归档后缀（整棵 `storages/` 改名成 `<dshHome>/storages.imported`）。 */
const ARCHIVE_SUFFIX = ".imported";

function checkpointOf(record: Record<string, unknown>, what: string): ProjectionCheckpoint {
  const rows = record["rows"] ?? {};
  if (!isProjectionCheckpoint(rows)) {
    throw new Error(`session-rdb: ${what} 的投影检查点不是「键 → 行对象」`);
  }
  return rows;
}

/**
 * 把一份 `storages/` 文件树搬进 RDB，然后把它归档。
 *
 * @param repository - 目标库的 storage 面（与会话表同一个库）。
 * @param options - `dshHome`（`storages/` 的父目录）。
 * @returns 搬进去的条数、域版本戳与归档位置。
 */
export async function importStorages(
  repository: StorageRepository,
  options: StoragesImportOptions,
): Promise<StoragesImportResult> {
  const storagesRoot = join(options.dshHome, "storages");
  const result: StoragesImportResult = {
    workspaces: 0,
    workspaceState: false,
    projcache: 0,
    archived: undefined,
  };

  const workspaceDocument = await readJson(join(storagesRoot, WORKSPACE_UNIT + ".json"));
  if (workspaceDocument !== undefined) {
    const tables = unitTables(workspaceDocument, WORKSPACE_UNIT, WORKSPACE_UNIT_VERSIONS);
    await repository.ensureDomainTables(WORKSPACE_UNIT, ["workspaces"]);
    await repository.insertUnitVersion(WORKSPACE_UNIT, WORKSPACE_UNIT_VERSION);
    const workspaces = recordView(tables["workspaces"]) ?? {};
    for (const [id, record] of Object.entries(workspaces)) {
      await repository.putDomainRecord(WORKSPACE_UNIT, "workspaces", id, record);
      result.workspaces += 1;
    }
    const global = workspaceDocument["global"];
    if (global !== undefined && global !== null) {
      await repository.writeDomainGlobal(WORKSPACE_UNIT, global);
      result.workspaceState = true;
    }
  }

  const projcacheEntries = await readProjcacheEntries(storagesRoot);
  if (projcacheEntries.length > 0) {
    await repository.ensureDomainTables(PROJCACHE_DOMAIN, [PROJCACHE_TABLE]);
    await repository.insertUnitVersion(PROJCACHE_DOMAIN, PROJCACHE_VERSION);
    for (const entry of projcacheEntries) {
      await repository.putProjcache(entry.sessionId, entry.rows);
      result.projcache += 1;
    }
  }

  // 搬完才归档：中途报错时文件原样留着，下一次还能再来一遍。
  result.archived = await archiveStorages(storagesRoot);
  return result;
}

// 整棵目录改名（同父目录内的改名是原子的）；目标名已被占时加序号，不覆盖上一次的归档。
async function archiveStorages(storagesRoot: string): Promise<string | undefined> {
  if (!(await exists(storagesRoot))) return undefined;
  const base = storagesRoot + ARCHIVE_SUFFIX;
  let target = base;
  for (let index = 2; await exists(target); index += 1) target = `${base}-${String(index)}`;
  await rename(storagesRoot, target);
  return target;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error: unknown) {
    if (recordView(error)?.["code"] === "ENOENT") return false;
    throw error;
  }
}

// 读一份 JSON 文档：不存在返回 undefined，存在但不是对象就报错（半个文档比没有更难查）。
async function readJson(path: string): Promise<Record<string, unknown> | undefined> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error: unknown) {
    if (recordView(error)?.["code"] === "ENOENT") return undefined;
    throw error;
  }
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) throw new Error(`session-rdb: ${path} 不是一份 JSON 对象`);
  return parsed;
}

function unitTables(
  document: Record<string, unknown>,
  name: string,
  versions: ReadonlySet<number>,
): Record<string, unknown> {
  const unit = recordView(document["unit"]);
  if (unit?.["name"] !== name) {
    throw new Error("storages document is not the '" + name + "' unit");
  }
  const version = unit["version"];
  if (typeof version !== "number" || !versions.has(version)) {
    throw new Error(
      "storages document '" +
        name +
        "' is stamped version " +
        String(version) +
        ", not in the accepted set",
    );
  }
  const tables = recordView(document["tables"]);
  if (tables === undefined) {
    throw new Error("storages document '" + name + "' has no tables object");
  }
  return tables;
}

async function readProjcacheEntries(storagesRoot: string): Promise<ImportedProjcache[]> {
  const entries: ImportedProjcache[] = [];
  const sessionsDir = join(storagesRoot, PROJCACHE_DOMAIN, "sessions");
  let files: string[];
  try {
    files = (await readdir(sessionsDir)).filter((name) => name.endsWith(".json")).sort();
  } catch (error: unknown) {
    if (recordView(error)?.["code"] !== "ENOENT") throw error;
    return readLegacyProjcache(join(storagesRoot, PROJCACHE_DOMAIN + ".json"));
  }
  for (const file of files) {
    const document = await readJson(join(sessionsDir, file));
    if (document === undefined) continue;
    const version = document["version"];
    if (typeof version !== "number" || !PROJCACHE_UNIT_VERSIONS.has(version)) {
      continue;
    }
    const record = recordView(document["record"]);
    if (record === undefined) continue;
    const rows = record["rows"] ?? {};
    if (!isProjectionCheckpoint(rows)) continue;
    entries.push({ sessionId: SessionId(file.slice(0, -".json".length)), rows });
  }
  return entries;
}

async function readLegacyProjcache(path: string): Promise<ImportedProjcache[]> {
  const document = await readJson(path);
  if (document === undefined) return [];
  const tables = unitTables(document, PROJCACHE_DOMAIN, PROJCACHE_UNIT_VERSIONS);
  const sessions = recordView(tables["sessions"]) ?? {};
  const entries: ImportedProjcache[] = [];
  for (const [sessionId, record] of Object.entries(sessions)) {
    entries.push({
      sessionId: SessionId(sessionId),
      rows: checkpointOf(recordView(record) ?? {}, `${sessionId}.json`),
    });
  }
  return entries;
}
