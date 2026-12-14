// 回合的折叠：一条日志 / 一批事件怎么变成 `t_session_turns` 的行（纯函数，不碰库）。
//
// 口径只有一条：`turn/start` 开一行、`turn/end` 收一行，回合号取事件自己的 `data.turn`。
// 写路径（append / fork 的尾巴）与回填（离线迁移）都从这里拿行，两处的折法不许各写一份。
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { recordView } from "../record.ts";

const TURN_START = "turn/start";
const TURN_END = "turn/end";

export type TurnStatus = "open" | "closed";

/** 一个回合的区间：`turn/start` 的 seq 到 `turn/end` 的 seq（开着的回合止于已知的末行）。 */
export interface TurnRow {
  readonly turnNo: number;
  readonly firstSeq: number;
  readonly lastSeq: number;
  readonly status: TurnStatus;
}

/** 一条回合边界：回合号、坐标与开或收。 */
export interface TurnEdge {
  readonly turnNo: number;
  readonly seq: number;
  readonly kind: "start" | "end";
}

// `data.turn` 是事件自带的回合号；不是安全整数就当这条事件没有回合（坏行不编一个号出来）。
function turnNoOf(event: SessionEvent): number | undefined {
  const turn = recordView(event.data)?.["turn"];
  return typeof turn === "number" && Number.isSafeInteger(turn) ? turn : undefined;
}

/**
 * 一条事件的回合边界（别的类型返回 undefined）。
 * @param event - 日志里的一条事件。
 * @returns 回合号 / 坐标 / 开或收；不是回合边界就没有。
 */
export function turnEdgeOf(event: SessionEvent): TurnEdge | undefined {
  const type = event.type as string;
  if (type !== TURN_START && type !== TURN_END) return undefined;
  const turnNo = turnNoOf(event);
  if (turnNo === undefined) return undefined;
  return { turnNo, seq: event.seq, kind: type === TURN_START ? "start" : "end" };
}

/**
 * 一批事件里的回合边界（按给的顺序）。
 * @param events - 一批事件（seq 升序）。
 * @returns 回合边界。
 */
export function turnEdgesOf(events: readonly SessionEvent[]): TurnEdge[] {
  const edges: TurnEdge[] = [];
  for (const event of events) {
    const edge = turnEdgeOf(event);
    if (edge !== undefined) edges.push(edge);
  }
  return edges;
}

/**
 * 把一批回合边界折成回合行（回填 / 整段重写用；边界按 seq 升序）。
 *
 * 只有 `turn/end` 没有 `turn/start` 的尾巴也建一行（`first_seq` 取那一行本身）：宁可行短，
 * 也不给一个猜出来的起点。
 * @param edges - 回合边界。
 * @returns 回合行，按回合首次出现的顺序。
 */
export function turnRowsOf(edges: readonly TurnEdge[]): TurnRow[] {
  const rows = new Map<
    number,
    { turnNo: number; firstSeq: number; lastSeq: number; status: TurnStatus }
  >();
  for (const edge of edges) {
    const row = rows.get(edge.turnNo);
    if (row === undefined) {
      rows.set(edge.turnNo, {
        turnNo: edge.turnNo,
        firstSeq: edge.seq,
        lastSeq: edge.seq,
        status: edge.kind === "start" ? "open" : "closed",
      });
      continue;
    }
    row.lastSeq = Math.max(row.lastSeq, edge.seq);
    if (edge.kind === "end") row.status = "closed";
  }
  return [...rows.values()];
}
