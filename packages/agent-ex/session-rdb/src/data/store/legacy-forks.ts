// 旧 fork 的识别（v3 → v4 的打开路径迁移）：v3 的 fork 把父会话的前缀**复制**进子会话的桥接行，
// v4 改成「1 行继承 + 读的时候拼父段」。这一步把旧子会话认回父会话：
//
// 1. 取子会话的前 `f_seed_length` 条桥接行（前缀）；
// 2. 在别的会话里找「同 seq 同 event_id」的整段前缀；找到就建继承行、把前缀的回合行复制过来、
//    再删掉子会话复制的那一份（同一份日志不再存两份）；
// 3. 找不到（父会话已被删 / 前缀被改过）就**退化为独立会话**（`f_seed_length` 清零），不丢数据。
//
// 幂等：已经有继承行的子会话跳过；整步在一个迁移事务里（失败回滚 + 不记账，下次打开重试）。
// 见 `.scratch/session-rdb-v4-实现细节.md` 第 6 节与 `designs/20261209-结构迁移与版本.md`。
import { E, type Database } from "@morlay/zephyr-rdb";
import { sessionEvents, sessionSegments, sessions } from "../entities/index.ts";
import { bridgeAtSeq, readInheritance, writeInheritance } from "./inheritance.ts";
import { copyTurnPrefix, readTurnCut } from "./session-turns.ts";

/** 一次识别的结果（用例与运维日志都用它）。 */
export interface LegacyForkReport {
  /** 认出并改成继承的子会话数。 */
  readonly identified: number;
  /** 认不出父会话、退化为独立会话的子会话 id。 */
  readonly degraded: readonly string[];
  /** 删掉的重复前缀桥接行数。 */
  readonly droppedRows: number;
}

/**
 * 识别旧 fork，把它们改成「继承 + 零复制」。
 * @param rdb - 迁移事务的执行面。
 * @param options - 降级告警出口（缺省不报，返回值里也带着降级清单）。
 * @returns 识别结果。
 */
export async function identifyLegacyForks(
  rdb: Database,
  options: { readonly warn?: (message: string) => void } = {},
): Promise<LegacyForkReport> {
  const sessionRows = sessions.table(rdb);
  const degraded: string[] = [];
  let identified = 0;
  let droppedRows = 0;

  const candidates: Array<{ id: string; seed: number; createdAt: number }> = [];
  for await (const row of sessionRows
    .select({
      id: sessionRows.f_session_id,
      seed: sessionRows.f_seed_length,
      createdAt: sessionRows.f_created_at,
    })
    .where(E.isNotNull(sessionRows.f_seed_length))) {
    const seed = Number(row.seed);
    if (seed <= 0) continue;
    candidates.push({ id: row.id, seed, createdAt: Number(row.createdAt) });
  }

  for (const child of candidates) {
    if ((await readInheritance(rdb, child.id)) !== undefined) continue;
    const prefix = await prefixOf(rdb, child.id, child.seed);
    // 前缀不齐（行被删过）：认不出父会话，退化成独立会话（把 `f_seed_length` 清掉，读法回到整段自读）。
    if (prefix.length !== child.seed) {
      await sessionRows.update({ f_seed_length: null }, E.eq(sessionRows.f_session_id, child.id));
      degraded.push(child.id);
      options.warn?.(
        "旧 fork 识别：会话 " +
          child.id +
          " 的前缀不完整（" +
          String(prefix.length) +
          "/" +
          String(child.seed) +
          "），按独立会话处理",
      );
      continue;
    }
    const parent = await parentOf(rdb, child.id, prefix);
    if (parent === undefined) {
      await sessionRows.update({ f_seed_length: null }, E.eq(sessionRows.f_session_id, child.id));
      degraded.push(child.id);
      options.warn?.(
        "旧 fork 识别：会话 " +
          child.id +
          " 找不到逐条相同的前缀（父会话可能已被删），按独立会话处理",
      );
      continue;
    }

    const uptoSeq = child.seed - 1;
    // 切点那一行的事件 id：旧 fork 的前缀逐条比对过，父在 `uptoSeq` 上的那一行就是它借的最后一行。
    const anchor = await bridgeAtSeq(rdb, parent, uptoSeq);
    await writeInheritance(rdb, {
      sessionId: child.id,
      parentSessionId: parent,
      uptoTurn: (await readTurnCut(rdb, parent, uptoSeq)) ?? 0,
      uptoSeq,
      uptoEventId: anchor?.fEventId ?? "",
      mode: "fork",
      createdAt: child.createdAt,
    });
    // 前缀的回合行：从父会话照搬（子会话自己那份内容相同，`insertIgnore` 不会重复写）。
    await copyTurnPrefix(rdb, parent, uptoSeq, child.id);
    droppedRows += await dropPrefixRows(rdb, child.id, child.seed);
    identified += 1;
  }
  return { identified, degraded, droppedRows };
}

// 子会话的前 prefix 条桥接行（按 seq 升序，要求 seq 从 0 连续）。
async function prefixOf(
  rdb: Database,
  id: string,
  prefix: number,
): Promise<Array<{ seq: number; eventId: string }>> {
  const links = sessionEvents.table(rdb);
  const rows: Array<{ seq: number; eventId: string }> = [];
  for await (const row of links
    .select({ seq: links.f_sequence, eventId: links.f_event_id })
    .where(E.and(E.eq(links.f_session_id, id), E.lt(links.f_sequence, prefix)))
    .orderBy("f_sequence")) {
    rows.push({ seq: row.seq, eventId: row.eventId });
  }
  return rows;
}

// 找父会话：seq 0 上是同一条事件、且前 prefix 条逐条相同的另一个会话。
// 多个候选（同一父的两个子会话互为候选）时优先「自己不是继承者」的那个（`f_seed_length` 为空），
// 再优先 head 更长的（真正持有这段前缀的会话）。
async function parentOf(
  rdb: Database,
  childId: string,
  prefix: ReadonlyArray<{ seq: number; eventId: string }>,
): Promise<string | undefined> {
  const first = prefix[0];
  if (first === undefined) return undefined;
  const links = sessionEvents.table(rdb);
  const seen: string[] = [];
  for await (const row of links
    .select({ id: links.f_session_id })
    .where(E.and(E.eq(links.f_event_id, first.eventId), E.eq(links.f_sequence, first.seq)))) {
    if (row.id !== childId && !seen.includes(row.id)) seen.push(row.id);
  }
  const scored: Array<{ id: string; root: number; head: number }> = [];
  for (const id of seen) {
    const own = await prefixOf(rdb, id, prefix.length);
    if (own.length !== prefix.length) continue;
    if (own.some((row, index) => row.seq !== index || row.eventId !== prefix[index]!.eventId))
      continue;
    const row = await sessionRowOf(rdb, id);
    if (row === undefined) continue;
    scored.push({ id, root: row.seed === null ? 1 : 0, head: row.head });
  }
  scored.sort((left, right) => right.root - left.root || right.head - left.head);
  return scored[0]?.id;
}

async function sessionRowOf(
  rdb: Database,
  id: string,
): Promise<{ seed: number | null; head: number } | undefined> {
  const sessionRows = sessions.table(rdb);
  for await (const row of sessionRows
    .select({ seed: sessionRows.f_seed_length, head: sessionRows.f_head_sequence })
    .where(E.eq(sessionRows.f_session_id, id))) {
    return { seed: row.seed === null ? null : row.seed, head: row.head };
  }
  return undefined;
}

// 删掉子会话复制的那份前缀（父会话的行不动），再把前缀上的压缩段收干净：
// 段是读边界、不属于继承——覆盖前缀的那些段在父会话名下，跨切点的那一段收成切点之后的部分。
async function dropPrefixRows(rdb: Database, childId: string, prefix: number): Promise<number> {
  const links = sessionEvents.table(rdb);
  const removed = await links.delete(
    E.and(E.eq(links.f_session_id, childId), E.lt(links.f_sequence, prefix)),
    ["f_event_id"],
  );
  const segments = sessionSegments.table(rdb);
  await segments.update(
    { f_start_seq: prefix },
    E.and(
      E.eq(segments.f_session_id, childId),
      E.lt(segments.f_start_seq, prefix),
      E.gte(segments.f_end_seq, prefix),
    ),
  );
  await segments.delete(
    E.and(E.eq(segments.f_session_id, childId), E.lt(segments.f_end_seq, prefix)),
  );
  return removed.length;
}
