// live 会话的内存 log 编辑面：快照、截断、整段替换（连带清掉数据面与 surface 的缓存）。
//
// 这些是**内存里那份日志**的操作，不是存储侧；rewind / fork / 覆盖导入共用它们。
//
// 上游 0.2.3 换了内部形状：`Session` 只剩 `log`（surface 已接受的引用）、`data`（数据面，写入的真正去处）
// 与 `surfaceManager` 三格——`derived` / `headerFold` / `contextFold` 那几处折叠搬进了数据面与 surface。
// 所以编辑要**两处一起动**（`log` 与 `data.events` 是同一批对象的两个引用），再把两边的缓存清掉。
import type { Session } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { recordView } from "../record.ts";

interface SurfaceFoldStateLike {
  nodes: number[];
  replaceGeneration: number;
  contentGeneration: number;
  projectedMessages: Map<unknown, unknown>;
  projections: Set<unknown>;
}

interface SurfaceManagerLike {
  _state: SurfaceFoldStateLike;
  _lastProcessedSeq: number;
  _pendingPlan?: unknown;
  baseSeq: number;
}

interface LiveSessionDataLike {
  events: SessionEvent[];
  eventsSnapshot?: unknown;
  folds?: WeakMap<object, unknown>;
}

// 上游 `Session` 的**私有面**：内存 log、数据面与 surface 折叠器（契约没有覆盖它们，改版就失配）。
// 取一次、判一次形状，之后按这个面读写；判不过就 fail loud —— 读的是内存里同一个对象，没有第二份。
interface LiveSessionPrivate {
  log: SessionEvent[];
  data: LiveSessionDataLike;
  surfaceManager: SurfaceManagerLike;
}

function isLiveSessionPrivate(value: unknown): value is LiveSessionPrivate {
  const record = recordView(value);
  if (record === undefined) return false;
  if (!Array.isArray(record["log"])) return false;
  const data = recordView(record["data"]);
  if (data === undefined || !Array.isArray(data["events"])) return false;
  return recordView(record["surfaceManager"]) !== undefined;
}

function livePrivateOf(session: Session): LiveSessionPrivate {
  if (!isLiveSessionPrivate(session)) {
    throw new Error(
      "session-rdb: upstream Session has no in-memory log face (private fields changed); cannot edit the live log",
    );
  }
  return session;
}

// 数据面的两级缓存：快照与按投影定义记的折叠结果，截断/替换之后都失效。
function resetDataCaches(data: LiveSessionDataLike): void {
  data.eventsSnapshot = undefined;
  data.folds = new WeakMap();
}

function resetSurfaceManager(surfaceManager: SurfaceManagerLike): void {
  const state = surfaceManager._state;
  state.nodes = [];
  state.replaceGeneration = 0;
  state.contentGeneration = 0;
  state.projectedMessages = new Map();
  state.projections = new Set();
  surfaceManager._lastProcessedSeq = surfaceManager.baseSeq - 1;
  surfaceManager._pendingPlan = undefined;
}

/**
 * 会话**当前内存 log** 的快照（复制一份）。用于「需要完整序列」的操作（首次落库的 seed、rewind / fork 的历史），
 * 不走已弃用的同步历史读 `snapshotEvents()`——那三个读口上游已声明「新调用禁止」，而这里要的是当前内存里
 * 那份完整日志，不是按需分页的历史。
 * @param session - 会话。
 * @returns 事件副本（调用方可以自由遍历）。
 */
export function liveEventsOf(session: Session): readonly SessionEvent[] {
  return [...livePrivateOf(session).log];
}

/**
 * 截断内存日志（rewind / 撤回）。
 * @param session - 会话。
 * @param newLength - 保留的事件条数。
 * @returns 截断后日志里最后一个 `turn/start` 的 turn 号（没有则 0）。
 */
export function truncateLiveSession(session: Session, newLength: number): number {
  const s = livePrivateOf(session);
  // 截断后 agent 的 turn 游标要跟着落在保留前缀的最后一个 turn 上：这里直接读**要保留的那段**。
  const lastTurn =
    s.log.slice(0, newLength).findLast((event) => event.type === "turn/start")?.data.turn ?? 0;
  s.log.length = newLength;
  s.data.events.length = newLength;
  resetDataCaches(s.data);
  resetSurfaceManager(s.surfaceManager);
  return lastTurn;
}

/**
 * 整段替换内存日志（fork / 覆盖导入）。
 * @param session - 会话。
 * @param events - 新的日志（调用方保证 seq 从 0 连续）。
 */
export function replaceLiveSessionLog(session: Session, events: readonly SessionEvent[]): void {
  const s = livePrivateOf(session);
  s.log.length = 0;
  s.log.push(...events);
  s.data.events.length = 0;
  s.data.events.push(...events);
  resetDataCaches(s.data);
  resetSurfaceManager(s.surfaceManager);
}
