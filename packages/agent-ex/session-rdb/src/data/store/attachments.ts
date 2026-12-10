// 附件引用索引（`t_attachment_refs`）：写路径记、事件删时跟着删、打开时回填、回收时读引用集。
//
// 引用只在**事件载荷**里认：`{ type: \'image\' | \'file\', attachment: { attachmentId: \'sha256:<hex>\' } }`。
// 别处出现的路径不算引用（不猜）；索引是派生数据——可以清空重建（回填就是它的 rebuild）。
// 设计见 `.agents/designs/20261209-附件引用索引与回收.md`。
import { E, fragment, type Database } from "@morlay/zephyr-rdb";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { attachmentRefs, events, sessionEvents } from "../entities/index.ts";
import { recordView } from "../record.ts";

const IMAGE = "image";
const FILE = "file";

/** 一条引用：哪个附件对象、哪种 part。 */
export interface AttachmentRef {
  readonly attachmentId: string;
  readonly kind: "image" | "file";
}

// `sha256:<64 hex>`：附件 id 的形状（上游 `AttachmentId` 的编码）。
const ATTACHMENT_ID = /^sha256:[0-9a-f]{64}$/u;

/**
 * 一条事件引用了哪些附件（纯函数，不碰库）。
 *
 * 递归走载荷：part 的形状是 `{ type, attachment }`，`attachment.attachmentId` 是内容寻址的 id。
 * 同一事件里同一个 id 只收一次（主键是 (会话, seq, 附件)，重复插入没有意义）。
 * @param event - 一条事件。
 * @returns 引用（按出现顺序、已去重）。
 */
export function attachmentRefsOf(event: SessionEvent): AttachmentRef[] {
  const found: AttachmentRef[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    const record = recordView(value);
    if (record === undefined) return;
    const type = record["type"];
    const attachment = recordView(record["attachment"]);
    const attachmentId = attachment?.["attachmentId"];
    if ((type === IMAGE || type === FILE) && typeof attachmentId === "string") {
      if (ATTACHMENT_ID.test(attachmentId) && !seen.has(attachmentId)) {
        seen.add(attachmentId);
        found.push({ attachmentId, kind: type });
      }
    }
    for (const item of Object.values(record)) visit(item);
  };
  visit(event.data);
  return found;
}

/**
 * 把一批事件的引用写进索引（写路径同一事务里调；同事件同 id 去重）。
 *
 * 归属是**事件**：同一个事件可以被多个会话的桥接行引用着（父的、被物化后的子的），所以索引行只记
 * 「这个事件引用了谁」——删会话不会连带删掉别人还在用的引用。
 * @param rdb - 事务作用域的执行面。
 * @param eventIds - 这批事件的 id（与 `batch` 一一对应，写路径铸的那批）。
 * @param batch - 这批事件（seq 升序）。
 */
export async function applyAttachmentRefs(
  rdb: Database,
  eventIds: readonly string[],
  batch: readonly SessionEvent[],
): Promise<void> {
  const rows: Array<{
    f_event_id: string;
    f_attachment_id: string;
    f_kind: string;
    f_created_at: number;
  }> = [];
  batch.forEach((event, index) => {
    const eventId = eventIds[index];
    if (eventId === undefined) return;
    for (const ref of attachmentRefsOf(event)) {
      rows.push({
        f_event_id: eventId,
        f_attachment_id: ref.attachmentId,
        f_kind: ref.kind,
        f_created_at: typeof event.time === "number" ? event.time : Date.now(),
      });
    }
  });
  if (rows.length === 0) return;
  await attachmentRefs
    .table(rdb)
    .insertMany(rows, { conflict: ["f_event_id", "f_attachment_id"] });
}

/**
 * 删掉「这批事件」的引用（截断 / 整段重写时跟着被删的事件行走）。
 *
 * 按**事件 id** 删，不按会话：截断删掉的是事件行，别的会话若还桥接同一批事件（物化后的子会话），
 * 那些桥接行也一并没了，所以引用确实该跟着走。
 * @param rdb - 事务作用域的执行面。
 * @param eventIds - 被删掉的事件 id。
 */
export async function deleteAttachmentRefsOfEvents(
  rdb: Database,
  eventIds: readonly string[],
): Promise<void> {
  if (eventIds.length === 0) return;
  const table = attachmentRefs.table(rdb);
  await table.delete(E.inList(table.f_event_id, [...eventIds]));
}

/**
 * 删掉「这个会话从 `fromSeq` 起」的事件引用：先取出那批 event id，再按事件删。
 * @param rdb - 事务作用域的执行面。
 * @param sessionId - 会话 id。
 * @param fromSeq - 起点（含）。
 */
export async function deleteAttachmentRefsFrom(
  rdb: Database,
  sessionId: string,
  fromSeq: number,
): Promise<void> {
  const links = sessionEvents.table(rdb);
  const eventIds: string[] = [];
  for await (const row of links
    .select({ id: links.f_event_id })
    .where(E.and(E.eq(links.f_session_id, sessionId), E.gte(links.f_sequence, fromSeq)))) {
    eventIds.push(row.id);
  }
  await deleteAttachmentRefsOfEvents(rdb, eventIds);
}

/**
 * 清掉**没有任何桥接行**支撑的引用（孤儿回收之后：那些事件已经不在任何会话的日志里）。
 *
 * 判据是「这个 event id 还在 `t_session_events` 里有桥接行吗」——引用按事件归属，所以这就是唯一一种问法。
 * 注意**不能**按「会话行还在吗」判：会话行删掉之后桥接行还留着（v4 的删除语义），它的引用必须一起留着。
 * @param rdb - 事务作用域的执行面。
 * @returns 删掉的行数。
 */
export async function pruneDanglingAttachmentRefs(rdb: Database): Promise<number> {
  const table = attachmentRefs.table(rdb);
  const links = sessionEvents.table(rdb);
  const rows = await table.delete(
    E.not(
      E.exists(
        links
          .select({ one: links.f_sequence })
          .where(E.eq(links.f_event_id, table.f_event_id))
          .toFragment(),
      ),
    ),
    ["f_attachment_id"],
  );
  return rows.length;
}
/**
 * 仍被引用（任何会话的任何事件）的附件 id 集合：回收拿它做差集。
 * @param rdb - 执行面。
 * @returns 附件 id 集合（`sha256:<hex>`）。
 */
export async function referencedAttachmentIds(rdb: Database): Promise<Set<string>> {
  const table = attachmentRefs.table(rdb);
  const ids = new Set<string>();
  for await (const row of table.select({ id: table.f_attachment_id }).groupBy(table.f_attachment_id)) {
    ids.add(row.id);
  }
  return ids;
}

/**
 * 索引行数（用例与运维看「回填有没有做」）。
 * @param rdb - 执行面。
 * @returns 行数。
 */
export async function countAttachmentRefs(rdb: Database): Promise<number> {
  const rows = await rdb.read<{ n: number | bigint }>(
    fragment(`SELECT COUNT(*) AS n FROM ${rdb.dialect.quote(attachmentRefs.name)}`),
  );
  return Number(rows[0]?.n ?? 0);
}

/**
 * 回填：老库没有索引，扫一遍带 `attachment` 的事件补出来（打开路径上的迁移，幂等）。
 *
 * 先用一条 `LIKE` 把「载荷里根本没有 attachment 字样」的行挡在 SQL 里（百万行里绝大多数是这种），
 * 再按主键分批读、分批插（绑定参数与内存都受控）；重跑靠主键冲突 `DO NOTHING` 续上。
 * @param rdb - 迁移事务的执行面。
 * @param batchSize - 每批读多少行（判据可以给小值验证分批）。
 * @returns 扫描过的事件行数（`scanned`）与写进去的索引行数（`written`）：日志里的「已处理 X/Y」用它。
 */
export async function backfillAttachmentRefs(
  rdb: Database,
  batchSize = 500,
): Promise<{ readonly scanned: number; readonly written: number }> {
  const eventsTable = events.table(rdb);
  const links = sessionEvents.table(rdb);
  const table = attachmentRefs.table(rdb);
  let written = 0;
  let scanned = 0;
  let cursor = 0;
  for (;;) {
    const batch: Array<{
      id: number;
      eventId: string;
      createdAt: number;
      data: string;
    }> = [];
    // 按 `t_events` 扫（引用按事件归属）：一个事件只有一行，桥接行可能有多行（父 + 物化后的子），
    // 所以这里**不能** join 桥接行，否则同一个事件会被扫到多次（虽然写入幂等，但「已处理 X/Y」会虚高）。
    for await (const row of eventsTable
      .select({
        id: eventsTable.f_id,
        eventId: eventsTable.f_event_id,
        createdAt: eventsTable.f_created_at,
        data: eventsTable.f_data,
      })
      .where(E.and(E.gt(eventsTable.f_id, cursor), E.like(eventsTable.f_data, '%"attachment"%')))
      .orderBy(eventsTable.f_id)
      .limit(batchSize)) {
      batch.push({
        id: row.id,
        eventId: row.eventId,
        createdAt: Number(row.createdAt),
        data: row.data,
      });
    }
    if (batch.length === 0) break;
    cursor = batch[batch.length - 1]!.id;
    scanned += batch.length;

    const rows: Array<{
      f_event_id: string;
      f_attachment_id: string;
      f_kind: string;
      f_created_at: number;
    }> = [];
    for (const row of batch) {
      const parsed: unknown = JSON.parse(row.data);
      for (const ref of attachmentRefsOfPayload(parsed)) {
        rows.push({
          f_event_id: row.eventId,
          f_attachment_id: ref.attachmentId,
          f_kind: ref.kind,
          f_created_at: row.createdAt,
        });
      }
    }
    if (rows.length > 0) {
      await table.insertMany(rows, { conflict: ["f_event_id", "f_attachment_id"] });
      written += rows.length;
    }
  }
  void links;
  return { scanned, written };
}
// 回填用：载荷是盘上的整条记录（`{...envelope, data}`）或旧代的「只有 data」，两种都认。
function attachmentRefsOfPayload(payload: unknown): AttachmentRef[] {
  const record = recordView(payload);
  if (record === undefined) return [];
  const outer = record["data"] === undefined ? record : record["data"];
  const found: AttachmentRef[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    const item = recordView(value);
    if (item === undefined) return;
    const type = item["type"];
    const attachment = recordView(item["attachment"]);
    const attachmentId = attachment?.["attachmentId"];
    if ((type === IMAGE || type === FILE) && typeof attachmentId === "string") {
      if (ATTACHMENT_ID.test(attachmentId) && !seen.has(attachmentId)) {
        seen.add(attachmentId);
        found.push({ attachmentId, kind: type });
      }
    }
    for (const child of Object.values(item)) visit(child);
  };
  visit(outer);
  return found;
}