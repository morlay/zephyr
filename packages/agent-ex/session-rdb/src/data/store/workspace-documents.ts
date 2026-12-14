import { randomUUID } from "node:crypto";
import { SESSION_FORMAT_VERSION } from "@morlay/dsh-session/contract";
import { E, type Database } from "@morlay/zephyr-rdb";
import { sessions, unitGlobals } from "../entities/index.ts";
import type { TableHandle } from "@morlay/zephyr-rdb";
import { domainRecordTable, domainTableName } from "../entities/v3/storage-records.ts";
import { recordView } from "../record.ts";

const WORKSPACE_DOMAIN = "workspace";
const WORKSPACE_TABLE = "workspaces";

// 文档里的 id 列表：只删得掉的字符串（非字符串原样留着，改文档不是清洗数据的地方）。
function isDropped(sessionId: unknown, drop: ReadonlySet<string>): boolean {
  return typeof sessionId === "string" && drop.has(sessionId);
}

function idTexts(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

// workspace 域记录表在库里的样子（`u_workspace_workspaces`）：它在域被声明并写过之后才存在。
async function workspaceTable(database: Database) {
  const existed = (await database.objectNames()).includes(
    domainTableName(WORKSPACE_DOMAIN, WORKSPACE_TABLE),
  );
  if (existed) return database.table(domainRecordTable(WORKSPACE_DOMAIN, WORKSPACE_TABLE));
  return undefined;
}

/**
 * workspace 的 global 写穿到会话行：归档与钉住仍是会话行上的标记（列表与删除都按会话查）。
 *
 * 文档是唯一的域存储，会话行上的 `f_archived_at` / `f_pinned_seq` 由它派生。找不到会话行的 id 跳过
 * （与既有语义一致）；归档集合里还没落会话行的 id 先补一行再打标记。
 * @param database - 执行面（调用方保证在写事务内）。
 * @param value - 刚写进 `unit_globals` 的那份 workspace 文档。
 */
export async function syncWorkspaceSessionFlags(database: Database, value: unknown): Promise<void> {
  const state = recordView(value);
  if (state === undefined) return;
  const table = sessions.table(database);

  const pinned = idTexts(state["pinnedSessionIds"]);
  // 钉住：先把不在集合里的置空，再按位置写（找不到会话行就跳过，与既有语义一致）。
  await table.update({ f_pinned_seq: null }, E.isNotNull(table.f_pinned_seq));
  for (const [position, sessionId] of pinned.entries()) {
    await table.update({ f_pinned_seq: position }, E.eq(table.f_session_id, sessionId));
  }

  const archived = idTexts(state["archivedSessionIds"]);
  await table.update({ f_archived_at: null }, E.isNotNull(table.f_archived_at));
  const stamp = Date.now();
  for (const sessionId of archived) {
    // 旧库的归档集合里可能有还没落会话行的 id：先补一行再打标记。
    await table.insertIgnore(
      {
        f_session_id: sessionId,
        f_head_event_id: "",
        f_head_sequence: -1,
        f_version: SESSION_FORMAT_VERSION,
        f_created_at: stamp,
        f_cwd: null,
        f_parent_session: "",
        f_seed_length: null,
        f_origin: null,
        f_delegation_depth: null,
        f_incarnation: randomUUID(),
        f_revision: 0,
        f_archived_at: stamp,
      },
      ["f_session_id"],
    );
    await table.update({ f_archived_at: stamp }, E.eq(table.f_session_id, sessionId));
  }
}

/**
 * workspace 域的 self-consistency：**一个 path 只归一个 workspace**，且 registry order 覆盖全部文档。
 *
 * 真机上踩到两次（同一份 6.2 GB 副本，修完第一个才露出第二个）：
 *  1. `workspace ... is absent from registry order`——两个搬移来源各写一遍 global，而 global 是「后到的
 *     不覆盖先到的」（`insertIgnore`），文档却是按 key 合并的，于是「文档 27 条、order 只有 16 个」。
 *  2. `path ... is claimed by both workspace A and workspace B`——同一段历史在两个来源里有两个不同的 id，
 *     `path` 却相同；并集就是「两条文档抢同一个目录」，应用启动直接拒绝。
 *
 * 口径：
 * - **按 path 去重**：同一个 path 的多条文档合成一条——留下 order 里先出现的那个 id（用户看得见的那条），
 *   其余文档的 `sessionIds` 并进留下的那条（去重、保持原顺序），然后删掉重复文档；
 * - **order 一个原有顺序都不动**（registry order 是用户拖出来的，不是字典序）：被删掉的重复 id 从 order 里
 *   去掉，缺的按 id 字典序追加；
 * - 已经自洽时什么都不写（幂等）。只处理 workspace 域——别的域的 global 形状各不相同，不臆造。
 * @param database - 迁移事务的执行面。
 * @returns 补进 order 的 id、被合并掉的重复文档 id，以及「真的对过账」（`false` = 这个库还没有
 * workspace 域，这次不记账，下次打开再试）。
 */
export async function reconcileWorkspaceRegistry(database: Database): Promise<{
  readonly added: readonly string[];
  readonly merged: readonly string[];
  readonly reconciled: boolean;
}> {
  const records = await workspaceTable(database);
  if (records === undefined) return { added: [], merged: [], reconciled: false };

  const globals = unitGlobals.table(database);
  let globalValue: string | undefined;
  for await (const row of globals
    .select({ value: globals.column("value") })
    .where(E.eq(globals.column("unit"), WORKSPACE_DOMAIN))) {
    globalValue = row.value;
  }
  if (globalValue === undefined) return { added: [], merged: [], reconciled: false };
  const state = recordView(JSON.parse(globalValue));
  if (state === undefined) return { added: [], merged: [], reconciled: false };

  const docs = await readWorkspaceDocs(records);
  const order = idTexts(state["workspaceIds"]);
  const rank = new Map(order.map((id, index) => [id, index]));

  // ① 按 path 去重：留下 order 里靠前的那个 id（都不在 order 里就留 id 最小的，保证确定性）。
  const byPath = new Map<string, string[]>();
  for (const [id, doc] of docs) {
    if (doc.path === undefined) continue;
    const group = byPath.get(doc.path) ?? [];
    group.push(id);
    byPath.set(doc.path, group);
  }
  const merged: string[] = [];
  for (const group of byPath.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((left, right) => {
      const leftRank = rank.get(left) ?? Number.MAX_SAFE_INTEGER;
      const rightRank = rank.get(right) ?? Number.MAX_SAFE_INTEGER;
      return leftRank - rightRank || left.localeCompare(right);
    });
    const keep = sorted[0];
    if (keep === undefined) continue;
    const duplicates = sorted.slice(1);
    const keepDoc = docs.get(keep);
    if (keepDoc === undefined) continue;
    const sessionIds = [...keepDoc.sessionIds];
    for (const duplicate of duplicates) {
      for (const sessionId of docs.get(duplicate)?.sessionIds ?? []) {
        if (!sessionIds.includes(sessionId)) sessionIds.push(sessionId);
      }
      await records.delete(E.eq(records.column("key"), duplicate));
      docs.delete(duplicate);
      merged.push(duplicate);
    }
    if (sessionIds.length !== keepDoc.sessionIds.length) {
      await records.update(
        { value: JSON.stringify({ ...keepDoc.snapshot, sessionIds }) },
        E.eq(records.column("key"), keep),
      );
    }
  }

  // ② order 与文档对齐：去掉没有文档的 id（被合并掉的重复项），缺的按 id 字典序追加。
  const keptOrder = order.filter((id) => docs.has(id));
  const added = [...docs.keys()].filter((id) => !keptOrder.includes(id)).sort();
  const nextOrder = [...keptOrder, ...added];
  const changed =
    merged.length > 0 ||
    nextOrder.length !== order.length ||
    nextOrder.some((id, index) => id !== order[index]);
  if (changed) {
    await globals.update(
      { value: JSON.stringify({ ...state, workspaceIds: nextOrder }) },
      E.eq(globals.column("unit"), WORKSPACE_DOMAIN),
    );
  }
  return { added, merged, reconciled: true };
}

// workspace 文档（key → path / sessionIds / 原样快照）：读一次，去重与写回都用它。
interface WorkspaceDoc {
  readonly path: string | undefined;
  readonly sessionIds: readonly string[];
  readonly snapshot: Record<string, unknown>;
}

async function readWorkspaceDocs(
  records: TableHandle<ReturnType<typeof domainRecordTable>>,
): Promise<Map<string, WorkspaceDoc>> {
  const docs = new Map<string, WorkspaceDoc>();
  for await (const row of records.select({
    key: records.column("key"),
    value: records.column("value"),
  })) {
    const snapshot = recordView(JSON.parse(row.value)) ?? {};
    const path = snapshot["path"];
    docs.set(row.key, {
      path: typeof path === "string" ? path : undefined,
      sessionIds: idTexts(snapshot["sessionIds"]),
      snapshot: { ...snapshot },
    });
  }
  return docs;
}

/**
 * 删除会话后清掉 workspace 文档里的归属与归档 / 钉住集合。
 *
 * 域存储只有 workspace 域那一份（记录表 + `unit_globals`），没有再 join 的归属表，所以删除路径得读改
 * 文档。调用方保证在写事务内：SQLite 用同一连接上的 `Database`，PG 用当前事务的 scoped `Database`。
 * @param database - 当前执行面（事务内就是 scoped 实例）。
 * @param ids - 刚删除的会话 id。
 */
export async function pruneWorkspaceDocuments(
  database: Database,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return;
  const drop = new Set<string>(ids);
  const records = await workspaceTable(database);
  if (records !== undefined) {
    for await (const row of records.select({
      key: records.column("key"),
      value: records.column("value"),
    })) {
      // 文档是之前写进去的 JSON：形状对不上就跳过这一行（清归属不该把别人的坏记录一起改掉）。
      const record = recordView(JSON.parse(row.value));
      const sessionIds = record?.["sessionIds"];
      if (record === undefined || !Array.isArray(sessionIds)) continue;
      const kept = sessionIds.filter((sessionId) => !isDropped(sessionId, drop));
      if (kept.length === sessionIds.length) continue;
      await records.update(
        { value: JSON.stringify({ ...record, sessionIds: kept }) },
        E.eq(records.column("key"), row.key),
      );
    }
  }

  const globals = unitGlobals.table(database);
  let globalValue: string | undefined;
  for await (const row of globals
    .select({ value: globals.column("value") })
    .where(E.eq(globals.column("unit"), WORKSPACE_DOMAIN))) {
    globalValue = row.value;
  }
  if (globalValue === undefined) return;
  const state = recordView(JSON.parse(globalValue));
  const archived = state?.["archivedSessionIds"];
  if (state === undefined || !Array.isArray(archived)) return;
  const pinned = Array.isArray(state["pinnedSessionIds"]) ? state["pinnedSessionIds"] : [];
  const archivedSessionIds = archived.filter((sessionId) => !isDropped(sessionId, drop));
  const pinnedSessionIds = pinned.filter((sessionId) => !isDropped(sessionId, drop));
  if (archivedSessionIds.length === archived.length && pinnedSessionIds.length === pinned.length) {
    return;
  }
  const next = { ...state, archivedSessionIds, pinnedSessionIds };
  await globals.update(
    { value: JSON.stringify(next) },
    E.eq(globals.column("unit"), WORKSPACE_DOMAIN),
  );
}
