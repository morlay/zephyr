// 回合表（`t_session_turns`）的库操作：写路径维护、fork 的切点与复制、离线回填。
//
// 表引用只在这里（`data/store/` 是表名的唯一 home）；行的折法在 `./turns.ts`。
import { E, expr, type Database } from "@morlay/zephyr-rdb";
import { events, sessionEvents, sessionTurns, sessions } from "../entities/index.ts";
import { turnEdgesOf, turnRowsOf, type TurnEdge, type TurnRow, type TurnStatus } from "./turns.ts";
import type { SessionEvent } from "@morlay/dsh-session/contract";

// 存下来的状态只有两种：认不出来的值 fail loud（把 "closed" 读成 "open" 会让切点悄悄退化）。
function statusOf(value: string): TurnStatus {
  if (value === "open" || value === "closed") return value;
  throw new Error(`session-rdb: 回合状态不是 open / closed（${value}）`);
}

const CONFLICT = ["f_session_id", "f_turn_no"] as const;

function rowOf(sessionId: string, row: TurnRow) {
  return {
    f_session_id: sessionId,
    f_turn_no: row.turnNo,
    f_first_seq: row.firstSeq,
    f_last_seq: row.lastSeq,
    f_status: row.status,
  };
}

/**
 * 一个会话的回合行（按回合号升序）。
 * @param rdb - 执行面（基础连接或事务作用域）。
 * @param id - 会话 id。
 * @returns 回合行。
 */
export async function readTurns(rdb: Database, id: string): Promise<TurnRow[]> {
  const table = sessionTurns.table(rdb);
  const rows: TurnRow[] = [];
  for await (const row of table
    .select({
      turnNo: table.f_turn_no,
      firstSeq: table.f_first_seq,
      lastSeq: table.f_last_seq,
      status: table.f_status,
    })
    .where(E.eq(table.f_session_id, id))
    .orderBy("f_turn_no")) {
    rows.push({
      turnNo: row.turnNo,
      firstSeq: row.firstSeq,
      lastSeq: row.lastSeq,
      status: statusOf(row.status),
    });
  }
  return rows;
}

/**
 * 切点的语义边界：`uptoSeq` 之内最后一个**完整闭合**的回合号。
 *
 * fork 只读这一条查询定回合边界（不读事件表）：切点落在回合中间时它给出的是那个之前的一回合。
 * @param rdb - 执行面。
 * @param id - 父会话 id。
 * @param uptoSeq - 前缀的最后一行（含）。
 * @returns 回合号；前缀里没有闭合回合时 undefined。
 */
export async function readTurnCut(
  rdb: Database,
  id: string,
  uptoSeq: number,
): Promise<number | undefined> {
  const table = sessionTurns.table(rdb);
  for await (const row of table
    .select({ turnNo: table.f_turn_no })
    .where(
      E.and(
        E.eq(table.f_session_id, id),
        E.lte(table.f_last_seq, uptoSeq),
        E.eq(table.f_status, "closed"),
      ),
    )
    .orderBy("f_last_seq", "desc")
    .limit(1)) {
    return row.turnNo;
  }
  return undefined;
}

/**
 * 把父会话前缀里的回合行复制给子会话（fork：前缀的回合按行照搬，事件一行不复制）。
 * @param rdb - 事务作用域的执行面。
 * @param parentId - 父会话 id。
 * @param uptoSeq - 前缀的最后一行（含）。
 * @param childId - 子会话 id。
 */
export async function copyTurnPrefix(
  rdb: Database,
  parentId: string,
  uptoSeq: number,
  childId: string,
): Promise<void> {
  const table = sessionTurns.table(rdb);
  // 源查询由表句柄与 `E.*` 算：常量列（子会话 id）走一个绑定参数的表达式，其余按前缀边界过滤。
  const source = table
    .select({
      sessionId: expr("?", [childId]),
      turnNo: table.f_turn_no,
      firstSeq: table.f_first_seq,
      lastSeq: table.f_last_seq,
      status: table.f_status,
    })
    .where(E.and(E.eq(table.f_session_id, parentId), E.lte(table.f_last_seq, uptoSeq)));
  await table.insertFromSelect(
    ["f_session_id", "f_turn_no", "f_first_seq", "f_last_seq", "f_status"],
    source.toFragment(),
    { conflict: [...CONFLICT] },
  );
}

/**
 * 一批事件对回合表的影响（append 的尾巴 / fork 的切点之后那几条）。
 *
 * 开：`insertIgnore` 建 open 行（重复的 start 不改已存在的行）；收：先把缺失的行补成 closed，再改这一行。
 * @param rdb - 事务作用域的执行面。
 * @param id - 会话 id。
 * @param batch - 这批要落库的事件（seq 升序）。
 */
export async function applyTurns(
  rdb: Database,
  id: string,
  batch: readonly SessionEvent[],
): Promise<void> {
  const edges: readonly TurnEdge[] = turnEdgesOf(batch);
  if (edges.length === 0) return;
  for (const row of turnRowsOf(edges)) await writeTurnRow(rdb, id, row);
}

// 一行的落法：开着的回合（只有 start）建一次就够；闭合的回合要覆盖 `f_last_seq` / `f_status`。
// `f_first_seq` 只在建行时写（被截断的回合保留它的起点，见 `truncateTurns`）。
async function writeTurnRow(rdb: Database, id: string, row: TurnRow): Promise<void> {
  const table = sessionTurns.table(rdb);
  await table.insertIgnore(rowOf(id, row), [...CONFLICT]);
  if (row.status !== "closed") return;
  await table.update(
    { f_last_seq: row.lastSeq, f_status: row.status },
    E.and(E.eq(table.f_session_id, id), E.eq(table.f_turn_no, row.turnNo)),
  );
}

/**
 * 截断回合：`fromSeq` 起不再有事件，跨过边界的那个回合收回成 open。
 *
 * **只动本会话自己的行**：父会话的回合行不在本会话名下，继承的前缀由读路径拼回来。
 * @param rdb - 事务作用域的执行面。
 * @param id - 会话 id。
 * @param fromSeq - 截断的起点（含）。
 */
export async function truncateTurns(rdb: Database, id: string, fromSeq: number): Promise<void> {
  const table = sessionTurns.table(rdb);
  await table.update(
    { f_last_seq: fromSeq - 1, f_status: "open" },
    E.and(
      E.eq(table.f_session_id, id),
      E.lt(table.f_first_seq, fromSeq),
      E.gte(table.f_last_seq, fromSeq),
    ),
  );
  await table.delete(E.and(E.eq(table.f_session_id, id), E.gte(table.f_first_seq, fromSeq)));
}

/**
 * 删光一个会话的回合行（删除 / 整段重写之前）。
 * @param rdb - 执行面。
 * @param id - 会话 id。
 */
export async function deleteTurns(rdb: Database, id: string): Promise<void> {
  const table = sessionTurns.table(rdb);
  await table.delete(E.eq(table.f_session_id, id));
}

/**
 * 按事件表回填回合（打开路径上的迁移：fork 的切点读它，半迁移的库会让 fork 切错）。
 *
 * 幂等：已经有回合行的会话直接跳过，插入带 `ON CONFLICT DO NOTHING`——中断后重跑不产生重复行。
 * 判据：每个会话的回合行数 = 它的 `turn/end` 事件数（回合都闭合的日志）。
 * @param rdb - 迁移事务的执行面。
 * @returns 本次回填的会话数（`filled`）与待回填的会话总数（`total`）：中断后重跑 `filled` 变小、`total`
 *   也只剩还没做的那些——日志里的「已处理 N/M」就是这么算的。
 */
export async function backfillSessionTurns(
  rdb: Database,
): Promise<{ readonly filled: number; readonly total: number }> {
  const turns = sessionTurns.table(rdb);
  const sessionRows = sessions.table(rdb);
  const missing: string[] = [];
  for await (const row of sessionRows
    .select({ id: sessionRows.f_session_id })
    .where(
      E.notInSubquery(
        sessionRows.f_session_id,
        turns.select({ id: turns.f_session_id }).toFragment(),
      ),
    )) {
    missing.push(row.id);
  }
  let filled = 0;
  for (const id of missing) {
    const edges = await turnEdgesInLog(rdb, id);
    if (edges.length === 0) continue;
    const rows = turnRowsOf(edges).map((row) => rowOf(id, row));
    await turns.insertMany(rows, { conflict: [...CONFLICT] });
    filled += 1;
  }
  return { filled, total: missing.length };
}

// 一个会话日志里的回合边界：只在桥接行 × 事件行的两列上折，不反序列化事件体。
// `f_data` 的两种写法（整条记录 / 只有 data）都认——与统计回填同一口径。
async function turnEdgesInLog(rdb: Database, id: string): Promise<TurnEdge[]> {
  const links = sessionEvents.table(rdb);
  const eventsTable = events.table(rdb);
  const turnNo = E.coalesce(
    E.jsonInt(eventsTable.f_data, "$.data.turn"),
    E.jsonInt(eventsTable.f_data, "$.turn"),
  );
  const edges: TurnEdge[] = [];
  for await (const row of links
    .select({
      seq: links.f_sequence,
      type: eventsTable.f_type,
      turnNo,
    })
    .join(events, E.eq(eventsTable.f_event_id, links.f_event_id))
    .where(
      E.and(
        E.eq(links.f_session_id, id),
        // 软删行不算：被 rewind 撤掉的回合不该进回合表（否则 fork 切点会错）。
        E.eq(links.f_deleted_at, 0),
        E.inList(eventsTable.f_type, ["turn/start", "turn/end"]),
      ),
    )
    .orderBy("f_sequence")) {
    if (row.turnNo === null) continue;
    edges.push({
      turnNo: Number(row.turnNo),
      seq: row.seq,
      kind: row.type === "turn/start" ? "start" : "end",
    });
  }
  return edges;
}
