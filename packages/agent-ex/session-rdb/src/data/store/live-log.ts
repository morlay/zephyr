// live 会话的内存 log 编辑面：快照、截断、整段替换（连带清掉数据面与 surface 的缓存）。
//
// 这些是**内存里那份日志**的操作，不是存储侧；rewind / fork / 覆盖导入共用它们。
//
// 上游 0.2.3 换了内部形状：`Session` 只剩 `log`（surface 已接受的引用）、`data`（数据面，写入的真正去处）
// 与 `surfaceManager` 三格——`derived` / `headerFold` / `contextFold` 那几处折叠搬进了数据面与 surface。
// 所以编辑要**两处一起动**（`log` 与 `data.events` 是同一批对象的两个引用），再把两边的缓存清掉。
import { SessionSeq } from "@morlay/dsh-session/contract";
import type { Session } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import type { ReplayRangeEvent } from "@morlay/session-rdb/contract";
import { recordView } from "../record.ts";
import { isStoredEvent } from "./log/rows.ts";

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
  /** `readonlyView()` 造出来的那一份转发视图（`ReadonlyArraySessionData.view`）。 */
  view?: unknown;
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

// 数据面的三级缓存：快照、按投影定义记的折叠结果、转发视图，截断/替换之后都失效。
//
// 第三级（`view`）不是多余的：投影的 cell 按 `session.readonlyView()` 这个**对象**缓存（`session-projection` 的
// `registration.cells: WeakMap<ReadonlySessionData, UnitCell>`），而增量推进的判据是
// `cell.observedSeq >= 本轮要折到的 seq` 就返回。截断让 seq 回退，`observedSeq` 仍然比新日志长，于是**截断之后
// 新写的事件永远折不进投影**：消息发出去了、`session/prompt` 也回了 accepted，界面上一直排队、不到 LLM。
// 清了这一格，下次 `readonlyView()` 给一张新视图，投影查不到 cell，按当前日志全量重折。
function resetDataCaches(data: LiveSessionDataLike): void {
  data.eventsSnapshot = undefined;
  data.folds = new WeakMap();
  data.view = undefined;
}

function resetSurfaceManager(surfaceManager: SurfaceManagerLike): void {
  const state = surfaceManager._state;
  state.nodes = [];
  // 两个 generation 是单调计数器，也是上游缓存失效的唯一判据：`Session.deriveMessages()` 的 `derived` /
  // `derivedNodes` 记着上次见到的 `contentGeneration`，不等才重建。归零等于退回旧值——截断前是 0 的
  // 普通会话因此不失效，`derivedNodes` 又大于截断后的 `nodes.length`，返回的仍是含被截掉消息的旧派生。
  state.replaceGeneration += 1;
  state.contentGeneration += 1;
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

// 上游 `Session.append` 的类型参数是 `SessionEventMap` 的判别联合，而写回的事件来自日志（`data` 只能是
// `unknown`）。所以这里按**运行期形状**取它的单条形态（与 `livePrivateOf` 同一手法：取一次、判一次形状，
// 判不过就 fail loud）；`data` 原样交回上游，JSON 校验与 surface 规则仍由它把关。
interface LiveAppendFace {
  append(type: string, data: unknown, opts?: unknown): unknown;
}

function liveAppendOf(session: Session): LiveAppendFace {
  const append = recordView(session)?.["append"];
  if (typeof append !== "function") {
    throw new Error(
      "session-rdb: upstream Session has no append (private face changed); cannot write the replay range back",
    );
  }
  return {
    append: (type, data, opts) =>
      Reflect.apply(append, session, opts === undefined ? [type, data] : [type, data, opts]),
  };
}

/**
 * 把**重放范围 + 闭合**写回活会话的内存 log（`seq` / `time` 由上游铸：正是保留长度之后的连续位）。
 *
 * 只走内存 log、不碰写句柄：句柄的已写水位已由截断复位，`session/event` 会把这几条排进它的批量窗口，
 * 随后重放写出的事件因此接在后缀之后（seq 不与后缀撞车）。
 * @param session - 活会话。
 * @param events - 要写回的事件（不带 seq / time）。
 * @param publish - 带 `ignorable` 信封的记录的发布口：上游 `Session.append` 打不上那个信封，
 *   这里在内存日志上落位之后由调用方按同一条事件总线补发，写句柄与订阅方看到的才和 `append` 一致。
 */
export function appendLiveSessionLog(
  session: Session,
  events: readonly ReplayRangeEvent[],
  publish?: (event: SessionEvent) => void,
): void {
  if (events.length === 0) return;
  const live = liveAppendOf(session);
  for (const event of events) {
    if (event.ignorable === true) {
      publish?.(appendIgnorableEvent(session, event));
      continue;
    }
    live.append(
      event.type,
      event.data,
      event.surfaceOp === undefined
        ? undefined
        : {
            surfaceOp: event.surfaceOp,
            ...(event.sourceEventSeqs === undefined
              ? {}
              : { sourceEventSeqs: event.sourceEventSeqs }),
          },
    );
  }
}

// 一条带 `ignorable` 信封的记录（实验插件的 `plugin:*` 事件）：上游 `Session.append` 无法给候选事件
// 打这个标记（只有 `appendPluginRecord` 能，而它不在能力层的出口面），所以直接在内存日志上落位——
// 与 `truncateLiveSession` / `replaceLiveSessionLog` 同一个私有面。`surfaceManager` 按
// `_lastProcessedSeq` 在下次操作时把新增这条补折（它是非 surface 事件，折出来是空操作）。
function appendIgnorableEvent(session: Session, event: ReplayRangeEvent): SessionEvent {
  const s = livePrivateOf(session);
  const raw = {
    type: event.type,
    seq: SessionSeq(s.log.length),
    time: Date.now(),
    data: structuredClone(event.data),
    ignorable: true as const,
    ...(event.surfaceOp === undefined ? {} : { surfaceOp: event.surfaceOp }),
    ...(event.sourceEventSeqs === undefined ? {} : { sourceEventSeqs: event.sourceEventSeqs }),
  };
  if (!isStoredEvent(raw)) {
    throw new Error(
      "session-rdb: replay range event " + event.type + " is not a storable session event",
    );
  }
  s.log.push(raw);
  s.data.events.push(raw);
  resetDataCaches(s.data);
  return raw;
}
