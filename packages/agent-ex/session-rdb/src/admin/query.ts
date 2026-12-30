// 会话查询（sessionQuery 那一行）：直接实现契约，直接查我们自己的库。
//
// 观测缓存与筛选条件各有自己的文件（observe-cache / filters）；这里只保留查询行本身。
// `Session` 是运行期类（`Session.create`），home 在包根（宿主值面）。
import type { Session } from "@morlay/dsh-session/contract";
import { interruptedTurnClosers, snapshotSessionEvent } from "@morlay/dsh-session";
import {
  type SessionEvent,
  type SessionHeader,
  SessionLogOffset,
  SessionSeq,
} from "@morlay/dsh-session/contract";
import { SessionData } from "@morlay/dsh-session/contract";
import type { SessionId } from "@morlay/dsh-session/contract";
import {
  SESSION_QUERY_READ_WINDOW_MAX,
  SessionQueryError,
  buildSessionEventRecords,
  buildSessionEventSearchDocuments,
  filterSessionEventDocuments,
  materializeSessionEventResultFilters,
  materializeSessionResultFilters,
} from "@morlay/dsh-session";
import { currentSurfaceEvents, traceEvent, traceSession } from "@morlay/dsh-session";
import type { SurfaceEvent } from "@morlay/dsh-session/contract";
import { detachedSessionOf } from "../data/detached-session.ts";
import { isKnownEventType } from "../data/event-shape.ts";
import { recordView } from "../data/record.ts";
import { isSurfaceEvent } from "../data/store/read-view/surface.ts";
import type {
  SessionEventReadRequest,
  SessionEventSearchDocument,
  SessionEventSearchPage,
  SessionEventTraceObservation,
  SessionEventWindow,
  SessionLineageTrace,
  SessionListMetadata,
  SessionLogSnapshot,
  SessionEventRecord,
  SessionObservation,
  SessionObservationOptions,
  SessionRecord,
  SessionSearchHit,
  SessionSearchPage,
  SessionSurfaceSnapshot,
  SessionTitleObservation,
  SessionTitleObservationResult,
} from "@morlay/dsh-session/contract";
import { foldSessionTitle } from "@morlay/dsh-conversation";
import {
  E,
  and,
  inList,
  isNotNull,
  isNull,
  ne,
  type Condition,
  type Database,
} from "@morlay/zephyr-rdb";
import type { SessionRdbStore } from "@morlay/session-rdb/contract";
import { asRdbStore } from "@morlay/session-rdb/contract";
import type { Backend } from "../data/backend.ts";
import { rowToEvent, rowToMeta } from "../data/store/log/rows.ts";
import { createLogRead } from "../data/store/log-read.ts";
import { isLegacyVersion } from "../data/store/read-view/legacy.ts";
import { rowCodec } from "../data/store/jsontext.ts";
import { readLatestTitleEvent } from "../data/store/session-ops.ts";
import {
  eventFilterCondition,
  sessionFilterCondition,
  type SessionFilterColumns,
} from "./filters.ts";
import type { SessionListFilter } from "@morlay/session-rdb/contract";
import { SessionProjections, SessionQuery, Sessions } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { inject, Injectable } from "@morlay/zephyr";

import { createObserveCache } from "./observe-cache.ts";

/** 一次完整读的结果（live 也一样：先 flush 再从库里读）。 */
interface LoadedLog {
  readonly header: SessionHeader;
  readonly inheritedEventCount: SessionLogOffset;
  readonly events: readonly SessionEvent[];
}
import { availabilityOf, currentSurfaceSeqs, searchDocumentOf } from "./filters.ts";

/**
 * `sessionQuery` 那一行：列表 / 读取 / 观测 / 标题 / 轨迹，全部直接读本包的库。
 *
 * 可选服务一律 `inject.optional`（契约令牌，不按字符串名字取）：测试装配与 headless 下投影注册表可能缺席，
 * 缺席时观测仍给出日志与游标，只是没有 `projections`——上游语义也是"注册表没装就没有快照"。
 * 代价与 `admin/store.ts` 同一个：提供者要排在会话行之前（zephyr 的 `optional` 参与装配排序）。
 *
 * **归档集合不从 workspace 域读**：那一行反过来注入本行的持久化，注入边成环会把 workspace 行排到
 * 本行之前（它在 init 里就 `storageDomain.open("workspace")`，那会儿 `rdb` 还没注册）。归档标记本来就
 * 落在 workspace 域的同一份存储里，本行的 `archivedSessionIds()` 直接读它——**同一份数据**，少一条边。
 */
@Injectable()
export class SessionQueryRdb extends SessionQuery {
  private readonly sessions = inject(Sessions);

  private readonly persistence = inject(SessionPersistence);

  private readonly projections = inject.optional(SessionProjections);

  // 数据面那一格（`ctx.sessionData`）：观测交出去的只读数据面只在 `fork` 那一刻用它——
  // 上游 `session/fork` 就是拿 `observeSession(...).data.fork(...)` 造子会话的。可选，缺席时 `fork`
  // 退回数组实现的行为（原样抛上游的 `SESSION_DATA_SERVICE_UNAVAILABLE`）。
  private readonly sessionData = inject.optional(SessionData);

  // 冷会话观察缓存：按 `(persistenceIdentity, revision)` 命中，容量来自落盘行。

  // 冷会话观察缓存容量（源包同名字段：查询行按它建缓存）。
  get preparedSessionCacheSize(): number {
    // 源包同名字段（可选）在契约面上没有：按记录读，缺了或不是数字就用 1。
    const size = recordView(this.persistence)?.["preparedSessionCacheSize"];
    return typeof size === "number" ? size : 1;
  }

  private readonly observe = createObserveCache({
    persistence: () => this.persistence,
    sessions: () => this.sessions,
    sessionData: () => this.sessionData,
    projections: () => this.projections,
    cacheSize: () => this.preparedSessionCacheSize,
    flushLive: (id) => this.flushLive(id),
    loadLog: (id, signal) => this.loadLog(id, signal),
    loadLogWindow: (id, window, signal) => this.loadLogWindow(id, window, signal),
  });

  // ---- 列表 ----

  /**
   * 列表：live 覆盖落库行，按创建时间倒序、id 升序（与上游 `compareSessions` 同序）。
   * 过滤下推 SQL（`filter` 缺省 = 全量，含归档与子会话）：`topLevel` 排除 `f_origin = 'subagent'`；
   * `archived` 按 `f_archived_at` 判空（`unarchived` 未归档 / `only` 仅归档 / 缺省或 `all` 不加条件）。
   * live 会话按同一过滤（origin 来自 header；归档用行上的标记）。
   */
  async listSessions(signal?: AbortSignal, filter?: SessionListFilter): Promise<SessionRecord[]> {
    signal?.throwIfAborted();
    const store = asRdbStore(this.persistence);
    const records = new Map<string, SessionRecord>();
    const condition = listSessionsCondition(filter, store.sessionFilterColumns());
    if (condition === undefined) {
      // 无过滤：沿用 persistence.list（带 formatStatus），全量（含归档）。
      const snapshots = await this.persistence.list(signal === undefined ? undefined : { signal });
      for (const snapshot of snapshots) {
        records.set(String(snapshot.header.id), {
          header: structuredClone(snapshot.header),
          live: false,
          persisted: true,
          ...(snapshot.formatStatus === undefined ? {} : { formatStatus: snapshot.formatStatus }),
        });
      }
    } else {
      const rows = await store.selectSessionRows(condition);
      signal?.throwIfAborted();
      for (const row of rows) {
        records.set(row.fSessionId, { header: rowToMeta(row), live: false, persisted: true });
      }
    }
    signal?.throwIfAborted();
    const archivedFilter = filter?.archived === "unarchived" || filter?.archived === "only";
    const archived = archivedFilter ? await this.archivedSessionIds() : undefined;
    for (const live of this.sessions.list()) {
      if (filter?.topLevel === true && live.header.origin === "subagent") continue;
      if (filter?.archived === "unarchived" && archived?.has(String(live.id)) === true) continue;
      if (filter?.archived === "only" && archived?.has(String(live.id)) !== true) continue;
      const durable = records.get(String(live.id));
      records.set(String(live.id), {
        header: structuredClone(live.header),
        live: true,
        persisted: durable !== undefined,
        formatStatus: "current",
      });
    }
    return [...records.values()].sort(
      (a, b) => b.header.createdAt - a.header.createdAt || a.header.id.localeCompare(b.header.id),
    );
  }

  // 归档集合：**按会话行**读（`f_archived_at` 非空的行；归档动作经 workspace 域状态写穿到行上）。
  // 不读 workspace 域状态、也不注入 workspace 域（免得注入边成环把 workspace 行排到本行之前，见文件头）。
  private async archivedSessionIds(): Promise<ReadonlySet<string>> {
    const rows = await asRdbStore(this.persistence).selectSessionRows();
    return new Set(rows.filter((row) => row.fArchivedAt !== null).map((row) => row.fSessionId));
  }

  // 筛选下推到 SQL：id / cwd / parent / createdAt 进 WHERE，只取命中的行。
  //
  // availability 不是列（live 是进程内事实、persisted 是"行存在"），所以按来源分流：要 persisted 才查库、
  // 要 live 才遍历 live 表；两者都要时取并集。归档过滤与排序仍在内存里做——它们是"这一层"的语义，不是列。
  async filterSessions(
    filters: Parameters<SessionQuery["filterSessions"]>[0],
    signal?: AbortSignal,
  ): Promise<SessionRecord[]> {
    signal?.throwIfAborted();
    const materialized = materializeSessionResultFilters(filters);
    const wants = availabilityOf(materialized);
    if (!wants.live && !wants.persisted) return [];
    const records = new Map<string, SessionRecord>();
    if (wants.persisted) {
      const store = asRdbStore(this.persistence);
      const rows = await store.selectSessionRows(
        sessionFilterCondition(materialized, store.sessionFilterColumns()),
      );
      signal?.throwIfAborted();
      for (const row of rows) {
        records.set(row.fSessionId, { header: rowToMeta(row), live: false, persisted: true });
      }
    }
    if (wants.live) {
      for (const live of this.sessions.list()) {
        const durable = records.get(String(live.id));
        records.set(String(live.id), {
          header: structuredClone(live.header),
          live: true,
          persisted: durable !== undefined,
          formatStatus: "current",
        });
      }
    }
    const archived = await this.archivedSessionIds();
    const accepted = [...records.values()].filter(
      (record) => archived.size === 0 || !archived.has(String(record.header.id)),
    );
    return accepted.sort(
      (a, b) => b.header.createdAt - a.header.createdAt || a.header.id.localeCompare(b.header.id),
    );
  }

  // ---- 读日志 ----

  /** 读一次完整日志并按上游语义回放校验（`Session.create` 在重建时抛错就是坏日志）。 */
  async readSession(sessionId: SessionId): Promise<SessionLogSnapshot> {
    const loaded = await this.loadLog(sessionId);
    // 整段构造：压缩点的**窗口构造**随上游 0.2.3-alpha.4 下线（`Session.fromData` 只认 seq 从 0 连续的日志），
    // 所以这里不再按段切——代价是回放跑整段日志。段边界仍只在窗口读那条路上生效。
    // 投影解释器按 store 登记的那一份传：日志里有必须折消息的事件时，缺了会在构造期直接抛。
    detachedSessionOf(
      loaded.header,
      loaded.events,
      loaded.inheritedEventCount,
      this.sessions.messageProjections,
      this.sessionData,
    );
    return {
      session: structuredClone(loaded.header),
      inheritedEventCount: loaded.inheritedEventCount,
      events: loaded.events.map(snapshotSessionEvent),
    };
  }

  /**
   * 一次完整日志：**只有库这一条读路径**。
   *
   * live 会话先把内存缓冲排空（`session/flush` 是上游的公开同步点，落盘行在它里面等写句柄排空），
   * 再从库里读——一个事实只有一个 home（见 `.agents/designs/20261209-会话日志、派生与继承.md`）。冷读补上中断轮次的
   * 闭合事件（与上游 cold read 同一个"平衡日志"口径）。
   */
  private async loadLog(sessionId: SessionId, signal?: AbortSignal): Promise<LoadedLog> {
    await this.flushLive(sessionId);
    const loaded = await asRdbStore(this.persistence).load(String(sessionId), signal);
    const events = [...loaded.events];
    // 只有冷读配平（与上游 `corpus.load` 同形）：live 会话的轮次可能正开着，补 closer 等于把正在跑的
    // 轮次读成「已中断闭合」，`cursor` 还会越过库 head。冷读的写者已经没了，尾部未闭合就是中断。
    const live = this.sessions.get(sessionId) !== undefined;
    return {
      header: loaded.meta,
      inheritedEventCount: SessionLogOffset(loaded.inheritedEventCount),
      events: live ? events : [...events, ...interruptedTurnClosers(events)],
    };
  }

  /**
   * 一段 seq 窗口：`fromSeq` 含、`toSeq` 不含；`toSeq` 省略即读到尾部。
   *
   * 与 `loadLog` 同一份"先 flush 再从库里读"的秩序，差别只在 WHERE：`seq` 区间进条件，只反序列化这一段。
   * 尾部读取（`toSeq` 省略）与冷读同一口径补 `interruptedTurnClosers`；**停在中途的窗口不补**——
   * 那时的末条不是日志末条，判不了"最后一轮有没有闭合"（与上游 `readColdSessionLog` 同一条判据）。
   * @param sessionId - 会话身份。
   * @param window - seq 窗口。
   * @param signal - 取消信号。
   * @returns header、继承前缀长度、已存储事件数与窗口内事件。
   */
  private async loadLogWindow(
    sessionId: SessionId,
    window: {
      readonly fromSeq?: number;
      readonly toSeq?: number;
      readonly floor?: "estimate" | "segment";
    },
    signal?: AbortSignal,
  ): Promise<{
    header: SessionHeader;
    inheritedEventCount: SessionLogOffset;
    persistedEventCount: SessionLogOffset;
    events: readonly SessionEvent[];
    // 实际读的起点（压缩段可能把它抬过请求的 `fromSeq`）。
    fromSeq: SessionLogOffset;
    // 这次抬升是不是压缩段给的（true = 权威边界，段之前没有可读的行）。
    floorRaisedBySegment: boolean;
  }> {
    await this.flushLive(sessionId);
    const read = await logReaderOf(asRdbStore(this.persistence)).read({
      id: sessionId,
      ...(window.fromSeq === undefined ? {} : { fromSeq: window.fromSeq }),
      ...(window.toSeq === undefined ? {} : { toSeq: window.toSeq }),
      ...(window.floor === undefined ? {} : { floor: window.floor }),
      payload: true,
    });
    signal?.throwIfAborted();
    if (read === undefined) throw notFound(sessionId);
    // 压缩段地板只在调用方点名 `floor: "segment"` 时生效：上下文装配类读（`readSurface` / resume 窗口）
    // 要的就是"段以下没有可读行"这个权威边界；而 `history` 分页用默认 `estimate`——界外还有更早的
    // append 事件可翻，段边界不能替它回答"没有了"（那样会把页过滤空）。地板由读入口算（`log-read`）。
    //
    // 延迟反序列化：读入口交回的是行（`f_data` 文本），事件对象在这里一次解析（实测懒解析只省 15%，
    // 却要背 Proxy 的全量退化代价）；解码仍只走 `rowCodec` 一处，将来换 scanner 只改那里。
    const events = read.rows.map((row) => rowCodec.parseRow(row));
    const live = this.sessions.get(sessionId) !== undefined;
    return {
      header: rowToMeta(read.row),
      inheritedEventCount: SessionLogOffset(read.row.fSeedLength ?? 0),
      persistedEventCount: SessionLogOffset(read.fromSeq + events.length),
      events:
        window.toSeq === undefined && !live
          ? [...events, ...interruptedTurnClosers(events)]
          : events,
      fromSeq: SessionLogOffset(read.fromSeq),
      // 段边界是权威边界（段之前的行本来就该看不见），估算出来的地板只是猜测——入口据此决定要不要回退全量。
      floorRaisedBySegment: read.floorRaisedBySegment,
    };
  }

  // live 会话的落库同步点：这一步之后库里的日志才等于内存里的日志。
  private async flushLive(sessionId: SessionId): Promise<void> {
    const live = this.sessions.get(sessionId);
    if (live !== undefined) await this.sessions.flush(live);
  }

  // ---- 标题 ----

  async readTitle(
    sessionId: SessionId,
    signal?: AbortSignal,
  ): Promise<SessionTitleObservation["title"]> {
    return (await this.readTitleSnapshot(sessionId, signal)).title;
  }

  async readTitleSnapshot(
    sessionId: SessionId,
    signal?: AbortSignal,
  ): Promise<SessionTitleObservation> {
    const [result] = await this.readTitleSnapshots([sessionId], signal);
    if (result === undefined) throw notFound(sessionId);
    if (result.status === "rejected") throw result.reason;
    return result.value;
  }

  async readTitleSnapshots(
    sessionIds: readonly SessionId[],
    signal?: AbortSignal,
  ): Promise<SessionTitleObservationResult[]> {
    // 逐个独立结算：一个会话读失败不连坐其它会话（上游 `projectMany` 同语义）；取消则整体抛。
    const seen = new Set<string>();
    const results: SessionTitleObservationResult[] = [];
    for (const sessionId of sessionIds) {
      if (seen.has(String(sessionId))) continue;
      seen.add(String(sessionId));
      try {
        results.push({
          sessionId,
          status: "fulfilled",
          value: await this.readTitleSnapshotOf(sessionId, signal),
        });
      } catch (error) {
        signal?.throwIfAborted();
        results.push({ sessionId, status: "rejected", reason: error });
      }
    }
    return results;
  }

  // 一条标题快照：**不读日志**。标题就是"最后一条 `session/title` 事件"（`foldSessionTitle` 等价于
  // `findLast`），所以一次 limit 1 的事件行读与折整段日志给出同一份快照（`messageSeqs` / `source` /
  // `updatedAt` 都取那条事件的坐标与载荷）。header 从会话行取（`headerOf` 不碰事件行）。
  private async readTitleSnapshotOf(
    sessionId: SessionId,
    signal?: AbortSignal,
  ): Promise<SessionTitleObservation> {
    const id = String(sessionId);
    // live 会话先排空内存缓冲：落盘行才等于内存里的日志。
    await this.flushLive(sessionId);
    const store = asRdbStore(this.persistence);
    const header = await store.headerOf(id, signal);
    signal?.throwIfAborted();
    if (header === undefined) throw notFound(sessionId);
    const latest = await readLatestTitleEvent(executionSurface(store), id);
    const title = latest === undefined ? undefined : foldSessionTitle([titleEventOf(latest)]);
    return {
      session: structuredClone(header.header),
      ...(title === undefined ? {} : { title }),
    };
  }

  // ---- 事件 ----

  // 事件列表：只取 (seq, type, time, surfaceOp) 四列，不反序列化任何事件 JSON。
  //
  // surface 两态在这里就能算：会话里没有 replace 时"有 surfaceOp 就是 current，否则 log-only"；
  // 有 replace 才需要读全量日志折叠（那时读的代价是判据要求，不是这里偷懒）。
  async listEvents(sessionId: SessionId): Promise<ReturnType<typeof buildSessionEventRecords>> {
    return await this.loadEventsForRecords(sessionId);
  }

  // 记录来源：没有 replace 的会话按四列坐标直接拼（不读 f_data）；有 replace 才读全量折叠。
  private async loadEventsForRecords(
    sessionId: SessionId,
  ): Promise<ReturnType<typeof buildSessionEventRecords>> {
    const id = String(sessionId);
    await this.flushLive(sessionId);
    const store = asRdbStore(this.persistence);
    if (await store.readModel().hasSurfaceReplace(id)) {
      return buildSessionEventRecords(sessionId, (await this.loadLog(sessionId)).events);
    }
    // 窄读：只取坐标四列（不反序列化事件体），继承会话的父段由读入口拼进来。
    const metas = (await logReaderOf(store).read({ id: sessionId, payload: false }))?.rows ?? [];
    return metas.map((meta) => ({
      sessionId,
      seq: SessionSeq(meta.fSequence),
      // `f_type` 是裸 TEXT：按已知事件类型表判一次，判不过就报出来（带会话与坐标，便于定位那一行）。
      type: eventTypeAt(meta.fType, id, meta.fSequence),
      time: meta.fCreatedAt,
      surface: meta.fSurfaceOp === null ? "log-only" : "current",
    }));
  }

  // 事件筛选：seq / time / type 进 WHERE，只反序列化命中的那几行；text 与 surface 在命中的行上再判。
  //
  // surface 分类要看**整段日志**（`foldSurface` 要求从 seq 0 连续，命中行单独折会直接报"不连续"），
  // 所以分类来自全量坐标（`selectEventMetas`：只有四列，不读 f_data），文本抽取只对命中行做。
  // 有 replace 的会话例外：谁覆盖了谁是折叠结果，只能读全量日志再筛（与上游同代价）。
  async filterEvents(
    sessionId: SessionId,
    filters: Parameters<SessionQuery["filterEvents"]>[1],
  ): Promise<SessionEventSearchDocument[]> {
    const materialized = materializeSessionEventResultFilters(filters);
    const store = asRdbStore(this.persistence);
    const id = String(sessionId);
    await this.flushLive(sessionId);
    const readModel = store.readModel();
    if (await readModel.hasSurfaceReplace(id)) {
      const loaded = await this.loadLog(sessionId);
      return filterSessionEventDocuments(
        buildSessionEventSearchDocuments(sessionId, loaded.events),
        materialized,
      );
    }
    const reader = logReaderOf(store);
    const current = currentSurfaceSeqs(
      coordinateOf((await reader.read({ id: sessionId, payload: false }))?.rows ?? []),
    );
    // 命中的行才读事件体：条件进 WHERE，读入口只交回命中那几行。
    const condition = eventFilterCondition(materialized, store.eventFilterColumns());
    const rows =
      (
        await reader.read({
          id: sessionId,
          ...(condition === undefined ? {} : { condition }),
          payload: true,
        })
      )?.rows ?? [];
    const documents = rows.flatMap((row) => {
      const document = searchDocumentOf(sessionId, rowToEvent(row), current);
      return document === undefined ? [] : [document];
    });
    return filterSessionEventDocuments(documents, materialized);
  }

  // surface 是**四列坐标折出来的**（seq + surfaceOp），只有命中的那几行才解码 f_data：
  // 整段日志里 log-only 的行（turn / step / inbox / 标题 …）与被替换掉的行都不再进内存。
  async readSurface(sessionId: SessionId): Promise<SessionSurfaceSnapshot> {
    const id = String(sessionId);
    await this.flushLive(sessionId);
    const store = asRdbStore(this.persistence);
    await store.ready;
    const readModel = store.readModel();
    const row = await readModel.getSession(id);
    if (row === undefined) throw notFound(sessionId);
    // 旧代（版本号落后）的行要走读视图的格式转换：转换按整段日志做，所以那条路仍然读全量。
    if (isLegacyVersion(row.fVersion)) {
      const loaded = await this.loadLog(sessionId);
      return {
        session: structuredClone(loaded.header),
        inheritedEventCount: loaded.inheritedEventCount,
        capturedThroughSeq: loaded.events.at(-1)?.seq ?? null,
        events: currentSurfaceEvents(sessionId, loaded.events),
      };
    }
    // 已压缩段的 log-only 行整段跳过（surface 行必须留着：replace 的端点是段里的节点），
    // 与 `f_surface_op` 同一口径——`segment IS NULL` 就是"还没被任何一次压缩收进段"。
    const reader = logReaderOf(store);
    const columns = readModel.columns.event;
    const metas =
      (
        await reader.read({
          id: sessionId,
          condition: E.or(E.isNull(columns.segment), E.isNotNull(columns.surface)),
          payload: false,
        })
      )?.rows ?? [];
    const nodes = currentSurfaceNodeSeqs(sessionId, coordinateOf(metas));
    const nodeRows =
      nodes.length === 0
        ? []
        : ((
            await reader.read({
              id: sessionId,
              condition: inList(columns.seq, nodes),
              payload: true,
            })
          )?.rows ?? []);
    const rowOf = new Map(nodeRows.map((nodeRow) => [nodeRow.fSequence, nodeRow]));
    // surface 行的 seq（升序）：replace 的 `sourceEventSeqs` 就是"区间内的 surface 行"——
    // 与读视图的 `recomputeReplaceProvenance` 同一公式（那条规则的家在 read-view/surface.ts），
    // 这里只是从坐标重算一次，不重算返回的事件就少一个派生字段。
    const surfaceSeqs = [...currentSurfaceSeqs(coordinateOf(metas))];
    const lastMeta = metas.at(-1);
    return {
      session: structuredClone(rowToMeta(row)),
      inheritedEventCount: SessionLogOffset(row.fSeedLength ?? 0),
      // **有意修正**：这里是"库里最后一行"的水位，不是"整段读回来那份数组的末行"。
      // 冷读会在内存里补合成 closer（`interruptedTurnClosers`），它**不落库**、也没有存储坐标，
      // 拿它当水位等于报一个库里不存在的位置；所以少那一条不是退化，是把水位收回它该指的行。
      capturedThroughSeq: lastMeta === undefined ? null : SessionSeq(lastMeta.fSequence),
      // 顺序是 surface 顺序（节点列表），不是 seq 顺序。
      events: nodes.flatMap((seq): SurfaceEvent[] => {
        const nodeRow = rowOf.get(seq);
        // 节点是上面按 surfaceOp 折出来的：没有 surfaceOp 的行不会进这个列表。
        if (nodeRow === undefined || nodeRow.fSurfaceOp === null) return [];
        // 有 `surfaceOp` 的行不一定是 surface 事件（桥接行可以挂在不认识的类型上）：判别式判一次再收窄。
        const event = rowToEvent(nodeRow);
        if (!isSurfaceEvent(event)) return [];
        const replace = replaceOpOf(nodeRow.fSurfaceOp);
        if (replace !== undefined) {
          event.sourceEventSeqs = surfaceSeqs
            .filter((item) => item >= replace.startSeq && item <= replace.endSeq)
            .map(SessionSeq);
        }
        // 快照回来的静态类型是「任意事件」：判别式再判一次（运行期同一份，只是把类型收回 surface 那一支）。
        const snapshot = snapshotSessionEvent(event);
        return isSurfaceEvent(snapshot) ? [snapshot] : [];
      }),
    };
  }

  // ---- 轨迹 ----

  async traceSession(sessionId: SessionId, signal?: AbortSignal): Promise<SessionLineageTrace> {
    return traceSession(await this.listSessions(signal), sessionId);
  }

  // **整段读**（诊断路径，低频优先正确）：轨迹的每一项都要看目标**之后**的日志——
  // `derivedEventSeqs` 是"更晚的事件引用了目标"，`replacedBy` / `replacementChain` /
  // `replacedEventSeqs` 是"目标被更晚的 replace 盖住"，前缀里都没有。读成空等于轨迹面板功能退化。
  async traceEvent(
    request: Parameters<SessionQuery["traceEvent"]>[0],
    signal?: AbortSignal,
  ): Promise<SessionEventTraceObservation> {
    const loaded = await this.loadLog(request.sessionId, signal);
    signal?.throwIfAborted();
    return {
      session: loaded.header,
      ...traceEvent(request.sessionId, loaded.events, request.seq),
    };
  }

  // 只要窗口：`seq ∈ [startSeq, seq + after]` 进 WHERE，所以一次只反序列化窗口那几行（不读整段日志）。
  async readEvent(
    request: SessionEventReadRequest,
    signal?: AbortSignal,
  ): Promise<SessionEventWindow> {
    const before = readWindow("before", request.before);
    const after = readWindow("after", request.after);
    const sessionId = request.sessionId;
    const seq = request.seq;
    const startSeq = SessionSeq(Math.max(0, seq - before));
    await this.flushLive(sessionId);
    const store = asRdbStore(this.persistence);
    // 窗口读走唯一入口：`seq ∈ [startSeq, seq + after]`（含端点的闭区间 → `toSeq` 不含的右界 +1）。
    const read = await logReaderOf(store).read({
      id: sessionId,
      fromSeq: startSeq,
      toSeq: seq + after + 1,
      payload: true,
    });
    signal?.throwIfAborted();
    if (read === undefined) throw notFound(sessionId);
    const rows = read.rows;
    const targetRow = rows.find((row) => row.fSequence === seq);
    if (targetRow === undefined) throw eventNotFound(sessionId, seq);
    const targetSnapshot = snapshotSessionEvent(rowToEvent(targetRow));
    // 行按 seq 升序且目标行必在其中，所以末行就是窗口末端（比"日志长度 - 1"少一次整段读）。
    // 冷会话的合成 closer 不进窗口：它是冷读配平补出来的，库里没有那一行。
    const endSeq = SessionSeq(rows.at(-1)?.fSequence ?? seq);
    return {
      session: structuredClone(rowToMeta(read.row)),
      inheritedEventCount: SessionLogOffset(read.row.fSeedLength ?? 0),
      target: targetSnapshot,
      events: rows.map((row) =>
        row.fSequence === seq ? targetSnapshot : snapshotSessionEvent(rowToEvent(row)),
      ),
      startSeq,
      endSeq,
    };
  }

  /**
   * 当前为该会话准备好的 detached `Session`（**测试与诊断用**，不进生产消费面）。
   *
   * 与 `persistence.backend` 同一口径：给测试与分支面观测"里面到底是什么"，不是契约成员。
   * 只读已缓存的条目，**不触发加载**——还没准备过（或窗口观察/无投影的路径）返回 `undefined`。
   * @param sessionId - 会话身份。
   * @returns 缓存的 prepared Session，或 undefined。
   */
  preparedSessionOf(sessionId: SessionId): Session | undefined {
    return this.observe.preparedSessionOf(sessionId);
  }

  // ---- 观测（切面与租约在 ./observe-cache.ts）----

  observeSession(
    sessionId: SessionId,
    options: SessionObservationOptions = {},
  ): Promise<SessionObservation> {
    return this.observe.observeSession(sessionId, options);
  }

  /**
   * 列表用的元数据：是否还没有 turn，以及最近一条人工提示词的时间（上游 0.2.3 新增的成员，
   * 取代了已下线的 `inspectSession`）。
   *
   * 与上游同一个口径：读 `snapshot(session, [key])` 折到当前 seq 的**完整**值，不用缓存提示
   * （上游 `SessionQueryEngine.getListMetadata` 读的是 awaited handle 的 `stateOf`，那同样是
   * `cellFor` 的惰性折叠，不是「别人算过的那份」）。
   *
   * 投影定义**不在本包注册**：上游 `session-query-sqlite` 在自己 init 里注册它，本包替代那条查询实现，
   * 所以注册由装配面的 `SessionListMetadataProjection` 补。没装那一行（或注册表缺席）时这里读不到值，
   * 退回投影定义的 `init`——「注册表里没有这个键」与「这个会话还没算过」是两件事，不能都当空白会话。
   * @param session - 实时或已准备的 Session。
   * @returns 空白标记与最近人工提示词时间（无则 `null`）。
   */
  getListMetadata(session: Session): SessionListMetadata {
    const values = this.projections?.getProjections(session, ["sessionListMetadata"]).values;
    return values?.sessionListMetadata ?? { blank: true, lastPromptAt: null };
  }

  searchSessions(): Promise<SessionSearchPage<SessionSearchHit>> {
    return Promise.reject(searchDisabled());
  }

  searchEvents(): Promise<SessionEventSearchPage> {
    return Promise.reject(searchDisabled());
  }
}

/** 一次搜索被拒的理由：本装配没有全文索引，搜索是显式失败而不是空结果。 */
function searchDisabled(): SessionQueryError {
  return new SessionQueryError(
    "session search is disabled: this deployment serves session queries from the rdb backend without a full-text index",
    "SESSION_QUERY_SEARCH_DISABLED",
  );
}

function notFound(sessionId: SessionId): SessionQueryError {
  return new SessionQueryError(
    `session "${String(sessionId)}" not found`,
    "SESSION_QUERY_SESSION_NOT_FOUND",
  );
}

function eventNotFound(sessionId: SessionId, seq: number): SessionQueryError {
  return new SessionQueryError(
    `session "${String(sessionId)}" has no event at seq ${String(seq)}`,
    "SESSION_QUERY_EVENT_NOT_FOUND",
  );
}

/**
 * 当前 surface 节点的 seq（surface 顺序）：**只看四列坐标**（seq + surfaceOp），不碰 f_data。
 *
 * 节点语义与 `foldSurface` 同一套：`append` 入列；`replace` 把 `startSeq..endSeq` 之间的节点换成自己。
 * 载荷级的校验（替换要引用全部被盖住的节点、tool/result 只能改 content、system 头受保护）不在这里做——
 * 那需要每条事件的 `data`，也就是这个函数要避开的整段读。
 * @param sessionId - 会话身份（错误信息用）。
 * @param metas - 全量事件坐标（`selectEventMetas`：不含 `f_data`）。
 * @returns 当前 surface 的节点 seq，按 surface 顺序。
 */
function currentSurfaceNodeSeqs(
  sessionId: SessionId,
  metas: ReadonlyArray<{ seq: number; surfaceOp: string | null }>,
): number[] {
  const nodes: number[] = [];
  for (const meta of metas) {
    if (meta.surfaceOp === null) continue;
    const replace = replaceOpOf(meta.surfaceOp);
    if (replace === undefined) {
      nodes.push(meta.seq);
      continue;
    }
    const start = nodes.indexOf(replace.startSeq);
    const end = nodes.indexOf(replace.endSeq);
    if (start === -1 || end === -1 || start > end) {
      // 与上游同一口径：replace 的端点必须在当前节点里，且起点不在终点之后。
      // **fail loud**：坏日志不静默"降级成 append"（那要整段事件的校验，正是这一行要避开的读）。
      throw new SessionQueryError(
        `invalid session surface: session "${String(sessionId)}" replacement at seq ${String(meta.seq)} does not cover current nodes (${String(replace.startSeq)}..${String(replace.endSeq)})`,
        "SESSION_QUERY_INVALID_SURFACE",
        { cause: { sessionId, seq: meta.seq } },
      );
    }
    nodes.splice(start, end - start + 1, meta.seq);
  }
  return nodes;
}

// 一条事件行的事件类型：`f_type` 是裸 TEXT，只有落在已知类型表里才算数（不认识的版本必须报出来）。
function eventTypeAt(type: string, sessionId: string, seq: number): SessionEventRecord["type"] {
  if (!isKnownEventType(type)) {
    throw new Error(
      `session-rdb: session "${sessionId}" 的 seq ${String(seq)} 事件类型 '${type}' 不在已知事件类型表里（日志来自别的 harness 版本？）`,
    );
  }
  return type;
}

/** 桥接行里的 replace 端点（`{"op":"replace","startSeq":…,"endSeq":…}`；旧写法是 `start` / `end`）。 */
/**
 * 事件行 → surface 判定要的两格（seq + surfaceOp）：读入口交回的是行，折叠与分类要的是坐标。
 * @param rows - 读入口交回的行。
 * @returns 坐标（`filters.ts` 与节点折叠共用这一份口径）。
 */
function coordinateOf(
  rows: readonly { fSequence: number; fSurfaceOp: string | null }[],
): Array<{ seq: number; surfaceOp: string | null }> {
  return rows.map((row) => ({ seq: row.fSequence, surfaceOp: row.fSurfaceOp }));
}

function replaceOpOf(raw: string): { startSeq: number; endSeq: number } | undefined {
  const parsed: unknown = JSON.parse(raw);
  const record = recordView(parsed);
  if (record === undefined || record["op"] !== "replace") return undefined;
  const startSeq = record["startSeq"] ?? record["start"];
  const endSeq = record["endSeq"] ?? record["end"];
  if (typeof startSeq !== "number" || typeof endSeq !== "number") return undefined;
  return { startSeq, endSeq };
}

/**
 * 存储的执行面（`Database`）：`session-ops` 的小读操作需要一个句柄，而契约面（`SessionRdbStore`）只给
 * 读模型。句柄就是后端那个`Backend.database`——与读面**同一个连接**，这里不新开连接、也不另立契约成员。
 * @param store - `sessionPersistence` 的 RDB 能力面。
 * @returns 后端的执行面句柄。
 */
function executionSurface(store: SessionRdbStore): Database {
  return backendOf(store).database;
}

/**
 * 日志行的唯一读入口（与数据面同一个实现：`data/store/log-read.ts`）。
 *
 * 查询面拿到的只是存储契约，不 new 一个后端：执行面就是后端那个句柄，读法在 `log-read` 里只有一份。
 * @param store - `sessionPersistence` 的 RDB 能力面。
 * @returns 读入口。
 */
function logReaderOf(store: SessionRdbStore): ReturnType<typeof createLogRead> {
  const backend = backendOf(store);
  return createLogRead({ ready: store.ready, backend: () => backend });
}

// 后端句柄：契约面只给读模型，日志行的读入口要执行面（与读面同一个连接，不新开连接）。
function backendOf(store: SessionRdbStore): Backend {
  const backend = (store as SessionRdbStore & { readonly backend?: Backend }).backend;
  if (backend === undefined) {
    throw new Error("session-rdb: 存储没有执行面（不是 RDB 后端）");
  }
  return backend;
}

/**
 * 一条 `session/title` 事件行 → 参与折叠的事件。
 *
 * 行里只有坐标与载荷三列对折叠有用（`foldSessionTitle` 读 `seq` / `time` / `data`），其余列给出空值：
 * 载荷解码（"整份记录"与"只有 data"两种形状）沿用 `rowToEvent`，不在这里另抄一套。
 * @param latest - `readLatestTitleEvent` 的行。
 * @returns 事件；`seq` 与 `time` 与落盘行一致。
 */
function titleEventOf(latest: {
  readonly fSequence: number;
  readonly fCreatedAt: number;
  readonly fData: string;
}): SessionEvent {
  return rowToEvent({
    fEventId: "",
    fSequence: latest.fSequence,
    fType: "session/title",
    fKind: "",
    fRole: "",
    fName: "",
    fActionId: "",
    fCreatedAt: latest.fCreatedAt,
    fData: latest.fData,
    fSurfaceOp: null,
  });
}

/** `session/list` 的 SQL 条件（缺省 undefined = 不过滤）：`topLevel` 排除子代理；`archived` 按行判空。 */
function listSessionsCondition(
  filter: SessionListFilter | undefined,
  columns: SessionFilterColumns,
): Condition | undefined {
  const conditions: Condition[] = [];
  if (filter?.topLevel === true) conditions.push(ne(E.coalesce(columns.origin, ""), "subagent"));
  if (filter?.archived === "unarchived") conditions.push(isNull(columns.archivedAt));
  else if (filter?.archived === "only") conditions.push(isNotNull(columns.archivedAt));
  return conditions.length === 0 ? undefined : and(...conditions);
}

/** 读窗口：省略是 0，越界或非整数显式报错（与上游同一个上限）。 */
function readWindow(name: "before" | "after", value: number | undefined): number {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0 || value > SESSION_QUERY_READ_WINDOW_MAX) {
    throw new SessionQueryError(
      `${name} must be an integer between 0 and ${String(SESSION_QUERY_READ_WINDOW_MAX)}`,
      "SESSION_QUERY_INVALID_WINDOW",
    );
  }
  return value;
}
