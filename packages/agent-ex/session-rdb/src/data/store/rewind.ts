// 就地截断（rewind）：**软删** `[atSeq, head]` 的桥接行，并把连带被砍的子会话也标成软删。
//
// 与 `deleteBridgeTail` 的区别是语义而不是动作清单：那边是「丢掉坏尾巴」（真删），这边是「用户撤回了这一段」
// （标记 + 可恢复）。所以这里**不删附件引用**：软删期间内容必须留着，删了下次整理会把恢复窗口里的图从磁盘删掉。
// 设计见 `.agents/designs/20261209-会话日志、派生与继承.md` 的「行为与边界」2（就地截断与软删）。
import { E, type Database } from "@morlay/zephyr-rdb";
import { events, sessionEvents, sessionSegments, sessions } from "../entities/index.ts";
import { SessionStoreError } from "../errors.ts";
import { recordView } from "../record.ts";
import { deleteInheritance, readInheritance } from "./inheritance.ts";
import { inheritedChildrenOf } from "./prefix-completeness.ts";
import { truncateTurns } from "./session-turns.ts";
import type { RewindOutcome } from "@morlay/session-rdb/contract";

// 结果形状的家在契约面（端点与写口共用）：这里只转出。
export type { RewindOutcome };

/** `rewindKeepLength` 的注入口：配平规则归端点面（`endpoint/balance.ts`），数据面只调用。 */
export type KeepLengthOf = (types: readonly string[], rawKeepLength: number) => number;

/**
 * 把会话就地截断到 `atSeq`（保留 `[0, atSeq)`，软删 `[atSeq, head]`）。
 * @param rdb - 事务作用域的执行面。
 * @param id - 会话 id。
 * @param atSeq - 切点（**不含**，与 fork 的 `atSeq` 相反）。
 * @param options - `keepLength`：配平规则（丢掉悬空的 `step/start`）；`now`：软删时间戳（默认 `Date.now()`）。
 * @returns 配平后的保留条数、软删行数、连带修剪的会话。
 * @throws `SESSION_REWIND_OUT_OF_RANGE` / `SESSION_REWIND_IN_PREFIX`。
 */
export async function rewindSession(
  rdb: Database,
  id: string,
  atSeq: number,
  options: { readonly keepLength: KeepLengthOf; readonly now?: number },
): Promise<RewindOutcome> {
  const sessionRows = sessions.table(rdb);
  // **只在「会话行查不到」时判 NOT_FOUND**：新建之后一条事件都没写的会话是合法状态，
  // `atSeq === 0` 对它是 no-op（早先按「没有桥接行」判会把这种新会话误报成不存在）。
  let head: number | undefined;
  for await (const row of sessionRows
    .select({ head: sessionRows.f_head_sequence })
    .where(E.eq(sessionRows.f_session_id, id))) {
    head = row.head;
  }
  if (head === undefined) {
    throw new SessionStoreError("SESSION_NOT_FOUND", "session " + id + " not found");
  }
  if (!Number.isSafeInteger(atSeq) || atSeq < 0 || atSeq > head + 1) {
    throw new SessionStoreError(
      "SESSION_REWIND_OUT_OF_RANGE",
      "rewind point " + String(atSeq) + " is out of range [0, " + String(head + 1) + "]",
    );
  }
  // 切点落进继承前缀：本会话一行都删不到（前缀不归它），要砍就得连父与兄弟分支一起砍——只给出口不给猜测。
  const inheritance = await readInheritance(rdb, id);
  if (inheritance !== undefined && atSeq <= inheritance.uptoSeq) {
    throw new SessionStoreError(
      "SESSION_REWIND_IN_PREFIX",
      "rewind point " +
        String(atSeq) +
        " is inside the inherited prefix (upto_seq " +
        String(inheritance.uptoSeq) +
        ")",
    );
  }

  // 配平：保留前缀尾部悬空的 `step/start` 一并丢掉（口径见 `endpoint/balance.ts`）。
  // 窗口是**前缀的尾部**（从切点往回扫到最近一个 `turn/end`，含），不是被删的那段：把被删那段交进去，
  // `rewindKeepLength` 算的是 `rawKeepLength - types.length` 起的那一段，丢掉的条数会凭空多出来。
  const types: string[] = [];
  for await (const row of prefixTailRows(rdb, id, atSeq)) types.push(row.type);
  types.reverse();
  const keptLength = options.keepLength(types, atSeq);
  const now = options.now ?? Date.now();
  // **先取子会话清单，再软删**：`catalogChildrenOf` 只认活行（`f_deleted_at = 0`），先软删就查不到
  // 被砍掉那段里的 catalog 了——连带修剪会静默失效。
  //
  // 两条判据：父日志里 `seq >= keptLength` 的 `subagent/catalog` 所指的子会话 + 继承行指向本会话的子会话，
  // 递归到孙。被修剪的子会话**同一事务里删掉继承行**：不删的话本会话的墓碑行永远收不掉，整理会永久
  // `PREFIX_INCOMPLETE`。
  const childIds = await childrenToPrune(rdb, id, keptLength);
  const removed = await softDeleteFrom(rdb, id, keptLength, now);
  const softDeletedSessions: string[] = [];
  for (const childId of childIds) {
    await markSessionDeleted(rdb, childId, now);
    softDeletedSessions.push(childId);
    softDeletedSessions.push(...(await pruneGrandchildren(rdb, childId, now)));
  }

  await truncateTurns(rdb, id, keptLength);
  const segments = sessionSegments.table(rdb);
  // 段是**读边界**（不是内容）：被砍掉的段留着会指向墓碑，删掉即可（下一次 compaction 事件会重新登记）。
  // 取舍：恢复**不把段还回来**——缺段只是下次读慢一点（退回整段读），功能正确；为它加一列软删不划算。
  await segments.delete(
    E.and(E.eq(segments.f_session_id, id), E.gte(segments.f_end_seq, keptLength)),
  );
  const previous = keptLength === 0 ? undefined : await prevBridgeOf(rdb, id, keptLength);
  await sessionRows.update(
    { f_head_event_id: previous?.eventId ?? "", f_head_sequence: keptLength - 1 },
    E.eq(sessionRows.f_session_id, id),
  );
  return { keptLength, softDeletedEvents: removed, softDeletedSessions };
}

/**
 * 恢复最近一次截断：把「`seq >= atSeq` 且 `deleted_at` 等于这一批最大值」的行还回来。
 * @param rdb - 事务作用域的执行面。
 * @param id - 会话 id。
 * @param atSeq - 截断时用的切点。
 * @returns 恢复后的保留条数（`head + 1`）。
 * @throws `SESSION_REWIND_TAKEN`：活行已经用掉了这段 seq（再恢复就是半还原）。
 */
export async function restoreRewind(
  rdb: Database,
  id: string,
  atSeq: number,
): Promise<RewindOutcome> {
  const links = sessionEvents.table(rdb);
  let batch = 0;
  for await (const row of links
    .select({ at: E.maxOf(links.f_deleted_at) })
    .where(
      E.and(
        E.eq(links.f_session_id, id),
        E.gte(links.f_sequence, atSeq),
        E.gt(links.f_deleted_at, 0),
      ),
    )) {
    batch = row.at;
  }
  if (batch === 0) {
    // 这里不能报 TAKEN：TAKEN 的语义是「seq 被新事件占用」。这个切点根本没有可恢复的批次，属于切点越界。
    throw new SessionStoreError(
      "SESSION_REWIND_OUT_OF_RANGE",
      "session " + id + " has no soft-deleted batch from seq " + String(atSeq) + " to restore",
    );
  }
  // 活行已经用到这段 seq：恢复就是半还原（新写的与还回来的混在一起），拒绝。
  let liveMax = -1;
  for await (const row of links
    .select({ at: E.maxOf(links.f_sequence) })
    .where(E.and(E.eq(links.f_session_id, id), E.eq(links.f_deleted_at, 0)))) {
    liveMax = row.at;
  }
  if (liveMax >= atSeq) {
    throw new SessionStoreError(
      "SESSION_REWIND_TAKEN",
      "session " + id + " kept writing after the rewind (live seq up to " + String(liveMax) + ")",
    );
  }
  await links.update(
    { f_deleted_at: 0 },
    E.and(
      E.eq(links.f_session_id, id),
      E.gte(links.f_sequence, atSeq),
      E.eq(links.f_deleted_at, batch),
    ),
  );
  const sessionRows = sessions.table(rdb);
  let head = atSeq - 1;
  for await (const row of links
    .select({ at: E.maxOf(links.f_sequence) })
    .where(E.and(E.eq(links.f_session_id, id), E.eq(links.f_deleted_at, 0)))) {
    head = row.at;
  }
  const latest = head < 0 ? undefined : await prevBridgeOf(rdb, id, head + 1);
  await sessionRows.update(
    { f_head_event_id: latest?.eventId ?? "", f_head_sequence: head },
    E.eq(sessionRows.f_session_id, id),
  );
  return { keptLength: head + 1, softDeletedEvents: 0, softDeletedSessions: [] };
}

// 切点之前的**活行**（按 seq 降序，只取类型给配平用）：扫到最近一个 `turn/end`（含）就停——
// 这就是 `rewindKeepLength` 要求的窗口（「覆盖到最近一个 `turn/end` 或前缀开头」）。
async function* prefixTailRows(
  rdb: Database,
  id: string,
  atSeq: number,
): AsyncGenerator<{ type: string }> {
  const links = sessionEvents.table(rdb);
  const eventsTable = events.table(rdb);
  for await (const row of links
    .select({ type: eventsTable.f_type })
    .join(events, E.eq(eventsTable.f_event_id, links.f_event_id))
    .where(
      E.and(
        E.eq(links.f_session_id, id),
        E.eq(links.f_deleted_at, 0),
        E.lt(links.f_sequence, atSeq),
      ),
    )
    .orderBy(links.f_sequence, "desc")) {
    yield { type: row.type };
    if (row.type === "turn/end") return;
  }
}

// 软删 `[fromSeq, …]` 的活行，返回软删行数。
async function softDeleteFrom(
  rdb: Database,
  id: string,
  fromSeq: number,
  now: number,
): Promise<number> {
  const links = sessionEvents.table(rdb);
  const rows = await links.update(
    { f_deleted_at: now },
    E.and(
      E.eq(links.f_session_id, id),
      E.eq(links.f_deleted_at, 0),
      E.gte(links.f_sequence, fromSeq),
    ),
    ["f_id"],
  );
  return rows.length;
}

// `seq` 那一行（活行）：head 复位要用它的事件 id。
async function prevBridgeOf(
  rdb: Database,
  id: string,
  seq: number,
): Promise<{ eventId: string } | undefined> {
  if (seq < 0) return undefined;
  const links = sessionEvents.table(rdb);
  for await (const row of links
    .select({ eventId: links.f_event_id })
    .where(
      E.and(
        E.eq(links.f_session_id, id),
        E.eq(links.f_sequence, seq - 1),
        E.eq(links.f_deleted_at, 0),
      ),
    )
    .limit(1)) {
    return { eventId: row.eventId };
  }
  return undefined;
}

// 这一轮要连带修剪的直接子会话（catalog 指到的 + 继承行指向本会话的）。
async function childrenToPrune(
  rdb: Database,
  id: string,
  fromSeq: number,
): Promise<readonly string[]> {
  const children = new Set<string>(await inheritedChildrenOf(rdb, id, fromSeq));
  for (const childId of await catalogChildrenOf(rdb, id, fromSeq)) children.add(childId);
  return [...children];
}

// 被修剪的子会话的**全部**后代：它们的父链断了，一轮扫掉（整段都在，不看 seq）。
async function pruneGrandchildren(
  rdb: Database,
  id: string,
  now: number,
): Promise<readonly string[]> {
  const pruned: string[] = [];
  for (const childId of await childrenToPrune(rdb, id, 0)) {
    await markSessionDeleted(rdb, childId, now);
    pruned.push(childId);
    pruned.push(...(await pruneGrandchildren(rdb, childId, now)));
  }
  return pruned;
}
// 父日志里 `seq >= fromSeq` 的 `subagent/catalog` 事件所指的子会话（从 `f_data` 取，不看 `f_parent_session`）。
async function catalogChildrenOf(rdb: Database, id: string, fromSeq: number): Promise<string[]> {
  const links = sessionEvents.table(rdb);
  const eventsTable = events.table(rdb);
  const children: string[] = [];
  for await (const row of links
    .select({ data: eventsTable.f_data })
    .join(events, E.eq(eventsTable.f_event_id, links.f_event_id))
    .where(
      E.and(
        E.eq(links.f_session_id, id),
        E.eq(links.f_deleted_at, 0),
        E.gte(links.f_sequence, fromSeq),
        E.eq(eventsTable.f_type, "subagent/catalog"),
      ),
    )) {
    const childId = childIdOfPayload(row.data);
    if (childId !== undefined) children.push(childId);
  }
  return children;
}

// 一条 `subagent/catalog` 载荷里的子会话 id（两种信封都认）。
function childIdOfPayload(data: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return undefined;
  }
  // 两种信封：`{data:{childId}}`（上游整条记录）与 `{childId}`（只有 data）。按记录读，不写断言。
  const outer = recordView(parsed);
  if (outer === undefined) return undefined;
  const inner = recordView(outer["data"]) ?? outer;
  const childId = inner["childId"];
  return typeof childId === "string" ? childId : undefined;
}

// 把会话标成软删，并删掉它的继承行（不删的话父的墓碑行永远收不掉，整理会永久 `PREFIX_INCOMPLETE`）。
async function markSessionDeleted(rdb: Database, id: string, now: number): Promise<void> {
  const sessionRows = sessions.table(rdb);
  await sessionRows.update({ f_deleted_at: now }, E.eq(sessionRows.f_session_id, id));
  await deleteInheritance(rdb, id);
}
