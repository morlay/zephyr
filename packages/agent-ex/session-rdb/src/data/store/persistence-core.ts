// 数据面的持久化核心：后端生命周期、读 / 写路径装配、handle 模型与日志入口的接线。
//
// 门面（admin/store.ts）继承它，只加管理面（查询 / 导入导出 / 运维 / 分支端口）。
import { join } from "node:path";
import {
  SESSION_FORMAT_VERSION,
  SessionId as toSessionId,
  SessionLogOffset,
} from "@morlay/dsh-session/contract";
import type { SessionEvent, SessionHeader, SessionId } from "@morlay/dsh-session/contract";
import {
  SessionPersistence,
  SessionPersistenceEvents,
} from "@morlay/dsh-session-persistence/contract";
import { SessionPersistenceRevision } from "@morlay/dsh-session-persistence";
import type {
  SessionAccess,
  SessionHandle,
  SessionPersistenceCreateOptions,
  SessionPersistenceListOptions,
  SessionPersistenceOpenOptions,
  SessionPersistenceStatOptions,
} from "@morlay/dsh-session-persistence/contract";
import type { Condition, Database } from "@morlay/zephyr-rdb";
import { AppEnv } from "@morlay/zephyr-app";
import { inject, Logger } from "@morlay/zephyr";
import { isLogger, Logger as StructuredLogger } from "@morlay/zephyr-log";
import { observedDatabase } from "./observed-database.ts";
import { appendLiveSessionLog, truncateLiveSession } from "./live-log.ts";
import { rewindKeepLength } from "@morlay/session-rdb/endpoint";
import { Sessions } from "@morlay/dsh-session/contract";
import { SessionEvents } from "@morlay/dsh-session/contract";
import type { Backend, EventRow, SessionRow } from "../backend.ts";
import type {
  EventFilterColumns,
  ReplayRangeEvent,
  SessionFilterColumns,
} from "@morlay/session-rdb/contract";
import { isStoredEvent } from "./log/rows.ts";
import { RdbBackendTracker } from "./handles.ts";
import type { RdbLogView, RdbStoreHost } from "./host.ts";
import { LiveRouting } from "./live-routing.ts";
import { createReadPath } from "./read-path.ts";
import { createLogRead, type LogRowsRequest, type LogRowsResult } from "./log-read.ts";
import { createWritePath } from "./write-path.ts";
import { createMaintenanceGate } from "./maintenance-gate.ts";
import { WriteGuard } from "../write-guard.ts";
import { openRdbBackend, type BackendConfig } from "./open.ts";
import { DEFAULT_ATTACHMENT_RETENTION_DAYS, DEFAULT_BUSY_TIMEOUT_MS } from "../version.ts";
import type { JournalMode } from "../version.ts";
import { createHandleModel } from "./handle-model.ts";
import { createLogEntries } from "./log-entries.ts";
import type { StorePorts } from "./store-ports.ts";
import type { ReadModel } from "../backend.ts";
import { SESSION_DELETE_UNSUPPORTED, upstreamCodedError } from "./upstream-errors.ts";

// 行配置：两个方言二选一；sqlite 的 `path` 省略时落到 `<dataDir>/sessions/sessions.sqlite`。
//
// 目录那一层与官方 jsonl 实现对齐（它落 `dataDir/sessions/`）：会话数据统一在 `sessions/` 下，
// 换实现时是"同一个目录里换个文件"，不是"数据从目录里挪到顶层"。
export type RdbConfig =
  | {
      readonly type: "sqlite";
      readonly path?: string | undefined;
      readonly journalMode?: JournalMode | undefined;
      readonly busyTimeout?: number | undefined;
      // 冷会话观察缓存容量（条数，最小 1）：每个条目持一份完整日志，越小越不放大内存。
      readonly preparedSessionCacheSize?: number | undefined;
      // 附件保留期（天）：回收只删早于它的对象（见 `admin/maintenance.ts` 的附件回收一步）。
      readonly attachmentRetentionDays?: number | undefined;
    }
  | {
      readonly type: "postgres";
      readonly connectionString: string;
      readonly schema?: string | undefined;
      readonly preparedSessionCacheSize?: number | undefined;
      readonly attachmentRetentionDays?: number | undefined;
    };

export const DEFAULT_CONFIG: RdbConfig = { type: "sqlite" };

const { SessionCreated, SessionEvent, SessionFlush, SessionDisposed } = SessionEvents;
const { SessionPersistenceFlush } = SessionPersistenceEvents;

/** `session-persistence/flush` 的合并窗（200 ms = 最多 5 Hz，与上游同名常量同值）。 */
const SESSION_PERSISTENCE_FLUSH_INTERVAL_MS = 200;

// 删除预留的两个词汇（`capabilities` 的返回值与 `reserveDeletion` 的兑现值）：契约面还没有它们的转出，
// 从契约方法签名派生，不另引一份上游类型（与 `agent-loop` 的 `AgentSetup` 同一手）。
type PersistenceCapabilities = ReturnType<SessionPersistence["capabilities"]>;
type DeletionReservation = Awaited<ReturnType<SessionPersistence["reserveDeletion"]>>;

/** 逻辑 store 身份的品牌类型（上游 `SessionPersistenceId`）；载体只有非空字符串。 */
type PersistenceId = NonNullable<SessionPersistence["persistenceId"]>;

/**
 * 判据：一串字符能不能当逻辑 store 的身份。
 *
 * 上游的品牌只活在类型层（`Branded<'SessionPersistenceId'>` 的载体会被 `JSON.stringify` 造出来），
 * 所以可判的只有载体本身：非空字符串（与 `SessionId` 那一族同一个口径）。
 * @param value - 任意值。
 * @returns 是不是一个 store 身份。
 */
function isPersistenceId(value: unknown): value is PersistenceId {
  return typeof value === "string" && value !== "";
}

/** 会话落盘的数据面核心（装配 + 契约转发）。 */
export abstract class RdbPersistenceCore extends SessionPersistence {
  constructor(readonly rowConfig: RdbConfig = DEFAULT_CONFIG) {
    super();
  }

  readonly identity: symbol = Symbol("sessionPersistence");

  // —— 落盘通知（上游 `session-persistence/flush`）与 store 身份（上游 `persistenceId`）——
  //
  // 这两块在上游住在 `SessionPersistence` 基类里（`persistenceId` 由构造参数算，`drainFlushed` 排空合并窗），
  // 本仓的契约抽象类把它们投影成 `abstract`；作为同一令牌的第二个实现，这里照基类那份语义补一份：
  //   - `persistenceId` = 逻辑 store 的稳定身份（本仓的 `storeIdentity`：跨实例 / 进程重启稳定，
  //     `rowRevision` 的串已经以它开头）；后端还没打开（不知道库是谁）时是 `undefined`，与上游
  //     「backend 没给 store 就没有 persistenceId」同一形状；
  //   - `notifyFlushed(id)` 记账并开一个 200 ms 的合并窗，`drainFlushed()` 把窗里那一批立即发出去
  //     （上游 `SESSION_PERSISTENCE_FLUSH_INTERVAL_MS` = 200，即最多 5 Hz）。
  //
  // 上游还多一条「没有任何监听者时不记账、不开窗」的省电分支：本仓的事件面（`EventEmitter`）没有查
  // 监听者的出口，这里省掉它——退路只是无接收方时多一个 200 ms 的 unref 定时器，行为不变。
  readonly flushed$ = new SessionPersistenceFlush();

  // 这两个字段**不叫** `flushedIds` / `flushTimer`：上游基类用那两个私有名字，而本仓的持久化类与上游
  // 类型会在消费方（测试）的 `Context` 上交叉成 `SessionPersistence & SessionPersistenceRdb`——两个类
  // 各有同名私有成员时那个交叉会被 TS 归约成 `never`。改名避开，语义不变。

  /** 合并窗里待发的会话 id（`drainFlushed` 排空）。 */
  private readonly flushPending = new Set<SessionId>();

  /** 合并窗的定时器（开窗后 200 ms 自动排空）。 */
  private flushWindowTimer: ReturnType<typeof setTimeout> | undefined;

  /** 逻辑 store 的稳定身份；后端还没打开时 `undefined`（见字段区说明）。 */
  get persistenceId(): SessionPersistence["persistenceId"] {
    const identity = this.storeIdentity;
    return isPersistenceId(identity) ? identity : undefined;
  }

  /**
   * 记一次「这个会话的落盘表示变了」，并入当前合并窗（窗满了由 `drainFlushed` 亲自发）。
   * @param sessionId - 落盘变了的会话。
   */
  protected notifyFlushed(sessionId: SessionId): void {
    this.flushPending.add(sessionId);
    if (this.flushWindowTimer !== undefined) return;
    const timer = setTimeout(() => {
      this.flushWindowTimer = undefined;
      this.drainFlushed();
    }, SESSION_PERSISTENCE_FLUSH_INTERVAL_MS);
    timer.unref();
    this.flushWindowTimer = timer;
  }

  /**
   * 立即发出合并窗里那一批 `session-persistence/flush` 并清掉定时器（没有待发就什么都不做）。
   * 派生索引信任自己的视图之前调它；服务卸载时也排空一次（同上游基类的 teardown effect）。
   */
  drainFlushed(): void {
    if (this.flushWindowTimer !== undefined) {
      clearTimeout(this.flushWindowTimer);
      this.flushWindowTimer = undefined;
    }
    if (this.flushPending.size === 0) return;
    const batch = [...this.flushPending];
    this.flushPending.clear();
    this.flushed$.emit(batch);
  }

  // `protected`：门面要拿数据根算附件目录（附件回收只删 `<数据根>/attachments/v1` 下的文件）。
  protected readonly appEnv = inject(AppEnv);

  protected readonly sessions = inject(Sessions);

  protected readonly logger = inject(Logger);

  /** 结构化日志面（装配给了就用；构造期是占位符，见 `isLogger`）。 */
  private readonly structuredProvided = inject.optional(StructuredLogger);

  // 会话的生命周期事件：挂在字段上，装配时由框架接上本行 ctx。
  readonly created$ = new SessionCreated();

  readonly event$ = new SessionEvent();

  readonly flush$ = new SessionFlush();

  readonly disposed$ = new SessionDisposed();

  protected readonly tracker = new RdbBackendTracker("session-rdb");

  protected readonly writeGuardState = new WriteGuard();

  /** 维护门：整理期间挡住写（所有写路径共用同一道门）。 */
  protected readonly maintenanceGate = createMaintenanceGate();

  protected backendState: Backend | undefined;

  private storeIdentity = "";

  protected liveRouting: LiveRouting | undefined;

  protected readPathState: ReturnType<typeof createReadPath> | undefined;

  protected writePathState: ReturnType<typeof createWritePath> | undefined;

  protected config: RdbConfig = DEFAULT_CONFIG;

  protected opened: Promise<void> = Promise.resolve();

  private host: RdbStoreHost | undefined;

  get ready(): Promise<void> {
    return this.opened;
  }

  // 冷会话观察缓存容量（源包同名字段：查询行按它建缓存）。
  get preparedSessionCacheSize(): number {
    return this.config.preparedSessionCacheSize ?? 1;
  }

  // 附件保留期（毫秒）：部署值，缺省 7 天（`data/version.ts` 的默认值口径）。
  protected get attachmentsRetentionMs(): number {
    const days = this.config.attachmentRetentionDays ?? DEFAULT_ATTACHMENT_RETENTION_DAYS;
    return days * 24 * 60 * 60 * 1000;
  }

  // 数据面端口：门面把这些入口交给 handle 模型 / 日志入口 / 运维动作（它们不认识本类）。
  private readonly ports: StorePorts = {
    ready: () => this.opened,
    backend: () => this.backendOf(),
    readPath: () => this.readPath(),
    writePath: () => this.writePath(),
    host: () => this.hostOf(),
    tracker: this.tracker,
    writeGuard: this.writeGuardState,
    maintenance: this.maintenanceGate,
    drainLiveWrites: () => this.drainLiveWrites(),
    revisionOf: (row) => this.rowRevision(row),
  };

  /** 日志行的唯一读入口：读路径与查询面都从它取行（`.agents/standards/READ_PATH.md`）。 */
  protected readonly logRead = createLogRead({
    ready: this.opened,
    backend: () => this.backendOf(),
  });

  private readonly handles = createHandleModel(this.ports);

  private readonly logEntries = createLogEntries(this.ports);

  /** 装配宿主端口、打开后端、接上读 / 写路径（onInit 里调用；打开不等完）。 */
  protected startPaths(): void {
    const host: RdbStoreHost = {
      tracker: this.tracker,
      readLog: (id, options, signal) => this.readLog(id, options, signal),
      materializeEmpty: (meta, inherited) => this.materializeEmpty(meta, inherited),
      appendBatch: (meta, inherited, events, torn) =>
        this.appendBatch(meta, inherited, events, torn),
    };
    this.host = host;
    // 后端的打开从 onInit 就开始，但**不在这里等完**：身份不符 / 版本不符要由**第一次读**报出来。
    // 判据是"坏库不该让装配失败"——装配失败等于整个宿主起不来，而这个库只是其中一行。
    // 挂一个空的 `catch` 防止打开失败变成未处理拒绝：真正的失败会原样抛给每个 `await opened` 的读。
    this.opened = this.openBackend();
    void this.opened.catch(() => undefined);
    this.readPathState = createReadPath({
      ready: this.opened,
      backend: () => this.backendOf(),
      read: this.logRead,
      tracker: this.tracker,
      logger: { warn: (message) => this.logger.warn(message) },
      revisionOf: (row) => this.rowRevision(row),
    });
    this.writePathState = createWritePath({
      ready: this.opened,
      backend: () => this.backendOf(),
      tracker: this.tracker,
      writeGuard: this.writeGuardState,
      maintenance: this.maintenanceGate,
      logger: { warn: (message) => this.logger.warn(message) },
      // 配平规则归端点面（`endpoint/balance.ts`），写路径只调用：数据面不认识「什么算悬空的 step/start」。
      keepLength: rewindKeepLength,
      // fork 读父前缀之前按会话汇合父的写者（上游 `create` 的「wait for an open writer of the parent」）。
      settleWriter: (id) => this.settleWriterOf(id),
      // 活会话的 log 与派生水位一起收口（截断之后内存里的那段必须跟着短，否则读出来还是旧长度）。
      truncateLive: (id, newLength) => this.truncateLiveLogOf(id, newLength),
      // 落盘表示变了的通知（上游 `session-persistence/flush`）：写路径的每个提交点都记一笔。
      notifyFlushed: (id) => this.notifyFlushed(id),
      truncateWriter: (id, newLength) => this.truncateWriterOf(id, newLength),
      readLog: async (id) => {
        const log = await this.readLog(id, {});
        return log === undefined
          ? undefined
          : { meta: log.meta, inheritedEventCount: log.inheritedEventCount, events: log.events };
      },
    });
  }

  // 派生水位复位挂在门面上（`admin/store.ts` 持有 `SessionDerivedStateRdb`）：数据面只回调，不认识它。
  protected onLiveTruncated: ((session: unknown) => void) | undefined;

  // 活 agent 的 turn 游标复位同样挂在门面上（数据面不认识 agent）：截断之后必须让它跟着日志走，
  // 否则重放那一轮的 turn 会接着**被截掉的那一轮**往下数，上游按 turn 折叠的投影找不到它。
  protected onLiveTurnReset: ((id: SessionId, turn: number) => void) | undefined;

  // 写句柄的已写水位跟着库的 head 一起复位（否则截断之后的写入会被当成「已经写过」整批丢掉）。
  private truncateWriterOf(id: SessionId, newLength: number): void {
    this.liveRouting?.truncate(id, newLength);
  }

  // 按会话汇合写者：先等活会话的写句柄就位（异步建的那一步），再等它把已接受的事件落盘。
  private async settleWriterOf(id: SessionId): Promise<void> {
    await this.liveRouting?.settled(id);
    await this.tracker.settleWriter(id);
  }

  // 截断活会话的内存 log（读出来也要跟着短），并复位派生水位（投影 cell / token-meter）。
  private truncateLiveLogOf(id: SessionId, newLength: number): number | undefined {
    const live = this.sessions.get(id);
    if (live === undefined) return undefined;
    // `truncateLiveSession` 顺手给出保留段里最后一个 `turn/start` 的 turn（没有就是 0）：
    // 那是重放要复用的号，agent 的游标得跟着它复位（旧实现 `phase.lastTurn = lastSeedTurn`）。
    const lastTurn = truncateLiveSession(live, newLength);
    this.onLiveTruncated?.(live);
    this.onLiveTurnReset?.(id, lastTurn);
    return lastTurn;
  }

  /** 接上 live 路由（四个生命周期事件 + 现场写句柄）。 */
  protected installLiveRouting(): void {
    this.liveRouting = new LiveRouting({
      host: this.hostOf(),
      events: {
        onCreated: (listener) => this.created$.on(listener),
        onEvent: (listener) => this.event$.on(listener),
        onFlush: (listener) => this.flush$.on(listener),
        onDisposed: (listener) => this.disposed$.on(listener),
      },
      hasStoredRow: async (id) => {
        // 与读路径同一前提：后端打开之后才知道库里有没有这一行。
        await this.opened;
        return (await this.backendOf().reads.getSession(id)) !== undefined;
      },
      assertVersion: (meta) => {
        if (meta.version !== SESSION_FORMAT_VERSION) {
          throw new Error(
            `session is stored in format v${String(meta.version)}, this build reads v${String(SESSION_FORMAT_VERSION)}`,
          );
        }
      },
      readLog: (id) => this.readLog(id, {}),
      sessions: () => this.sessions.list(),
      create: (header, inherited) =>
        this.create(header, { inheritedEventCount: SessionLogOffset(Number(inherited)) }),
      openWrite: (id) => this.open(id, "write"),
      warn: (message) => this.logger.warn(message),
      error: (message) => this.logger.error(message),
      close: () => this.shutdown(),
    });
    this.liveRouting.install();
  }

  // storage 接管要的库句柄：等后端打开，再把它的 storage 面交出去。
  async storageRepository(): Promise<import("@morlay/session-rdb/contract").StorageRepository> {
    await this.opened;
    return this.backendOf().storage;
  }

  // —— 内部访问器（测试与分支/管理面用）——
  // 打开后的后端：read-path / branch 的用例读 `backend.reads` 观测"读了几次事件行"。
  get backend(): Backend {
    return this.backendOf();
  }

  // 写者位点守卫：分支的 rewind 与写路径共用（测试用它造并发写者的前态）。
  get writeGuard(): WriteGuard {
    return this.writeGuardState;
  }

  // 读面：条件查询（筛选下推到 SQL 用）。要等后端打开——没打开时调用会抛"还没打开"，那是装配错误。
  readModel(): ReadModel {
    return this.backendOf().reads;
  }

  // 筛选下推的列引用（取表在 read-model，这里只转发）。
  sessionFilterColumns(): SessionFilterColumns {
    return this.readModel().columns.session;
  }

  eventFilterColumns(): EventFilterColumns {
    return this.readModel().columns.event;
  }

  selectSessionRows(condition?: Condition): Promise<SessionRow[]> {
    return this.readModel().selectSessionRows(condition);
  }

  selectEventRows(id: string, condition?: Condition): Promise<EventRow[]> {
    return this.readModel().selectEventRows(id, condition);
  }

  // 契约的 close：关句柄、关后端（卸载时也走它）。
  async close(): Promise<void> {
    await this.shutdown();
  }

  // 契约转发：实现体在 handle 模型与日志入口里（它们只认端口，不认识本类）。
  create(header: SessionHeader, options?: SessionPersistenceCreateOptions): Promise<SessionHandle> {
    return this.handles.create(header, options);
  }

  open(id: SessionId, access: SessionAccess, options?: SessionPersistenceOpenOptions) {
    return this.handles.open(id, access, options);
  }

  stat(id: SessionId, options?: SessionPersistenceStatOptions) {
    return this.handles.stat(id, options);
  }

  list(options?: SessionPersistenceListOptions) {
    return this.handles.list(options);
  }

  /**
   * 本后端不支持契约的删除预留：fork 的子会话与父会话共用同一批事件行（前缀共享），
   * 单个会话的事件行删不掉（与上游 SQLite 后端同口径）。删除会话走管理面 `deleteSession`，
   * 它只删桥接行，孤儿事件行交给「整理数据」回收。
   * @returns `delete: false`。
   */
  capabilities(): PersistenceCapabilities {
    return { delete: false };
  }

  /**
   * 拒绝删除预留（`capabilities()` 报 `delete: false`）：理由见 `capabilities`。
   * @param id - 请求预留的会话。
   * @returns 永不兑现；总是拒绝。
   * @throws Error 带 `SESSION_DELETE_UNSUPPORTED` 码（上游契约的拒绝码）。
   */
  reserveDeletion(id: SessionId): Promise<DeletionReservation> {
    return Promise.reject(
      upstreamCodedError(
        SESSION_DELETE_UNSUPPORTED,
        "session " + id + " cannot be deleted: session-rdb does not support deletion",
      ),
    );
  }

  headerOf(id: string, signal?: AbortSignal) {
    return this.handles.headerOf(id, signal);
  }

  listSnapshots(signal?: AbortSignal) {
    return this.handles.listSnapshots(signal);
  }

  readStoredRevision(id: SessionId, signal?: AbortSignal) {
    return this.handles.readStoredRevision(id, signal);
  }

  flush(): Promise<void> {
    return this.logEntries.flush();
  }

  load(id: string, signal?: AbortSignal) {
    return this.logEntries.load(id, signal);
  }

  readFrom(id: string, fromSeq: number, signal?: AbortSignal) {
    return this.logEntries.readFrom(id, fromSeq, signal);
  }

  readRaw(id: string, signal?: AbortSignal) {
    return this.logEntries.readRaw(id, signal);
  }

  readRawEvents(id: string, signal?: AbortSignal) {
    return this.logEntries.readRawEvents(id, signal);
  }

  async append(id: string, events: readonly SessionEvent[]): Promise<void> {
    const handle = await this.open(toSessionId(id), "write");
    try {
      await handle.append(events);
    } finally {
      await handle.close();
    }
  }

  // 重放范围 + 闭合的写回：`seq` 从保留长度起连续。活会话进内存 log（写句柄由 live 路由跟着走），
  // 冷会话按 `keptLength` 编号直接落库——两条形态在这里收口，端点只管「写什么」。
  async appendSuffix(
    id: string,
    keptLength: number,
    events: readonly ReplayRangeEvent[],
  ): Promise<number> {
    await this.opened;
    if (events.length === 0) return 0;
    const live = this.sessions.get(toSessionId(id));
    if (live !== undefined) {
      // 带 `ignorable` 信封的事件上游 `Session.append` 写不了（见 `appendLiveSessionLog`），
      // 由这里按同一个事件总线把那条补发出去，写句柄与订阅方看到的才和 `append` 一致。
      appendLiveSessionLog(live, events, (event) => this.event$.emit(live, event));
      // 落库之后再返回：读回来的形状与内存里那份一致（写不进去就原样抛，不留「截断成功、后缀没落库」）。
      await this.sessions.flush(live);
      return events.length;
    }
    const now = Date.now();
    await this.append(
      id,
      events.map((event, index) => storedSuffixEvent(event, keptLength + index, now)),
    );
    return events.length;
  }

  async createAndAppend(
    header: SessionHeader,
    events: readonly SessionEvent[],
    inheritedEventCount?: number,
  ): Promise<void> {
    const handle = await this.create(
      header,
      inheritedEventCount === undefined
        ? undefined
        : { inheritedEventCount: SessionLogOffset(inheritedEventCount) },
    );
    try {
      if (events.length > 0) await handle.append(events);
    } finally {
      await handle.close();
    }
  }

  readLog(
    id: SessionId,
    options: { fromSeq?: number; toSeq?: number } = {},
    signal?: AbortSignal,
  ): Promise<RdbLogView | undefined> {
    return this.readPath().readLog(id, options, signal);
  }

  /** 日志行的一次读（查询面与端点用：窗口 / 地板 / 条件 / 事件体）。 */
  readLogRows(request: LogRowsRequest): Promise<LogRowsResult | undefined> {
    return this.logRead.read(request);
  }

  materializeEmpty(meta: SessionHeader, inheritedEventCount: SessionLogOffset): Promise<void> {
    return this.writePath().materializeEmpty(meta, inheritedEventCount);
  }

  appendBatch(
    meta: SessionHeader,
    inheritedEventCount: SessionLogOffset,
    events: readonly SessionEvent[],
    tornTruncateTo?: number,
  ): Promise<boolean> {
    return this.writePath().appendBatch(meta, inheritedEventCount, events, tornTruncateTo);
  }

  protected async openBackend(): Promise<void> {
    this.backendState = await openRdbBackend(this.backendConfig());
    await this.backendState.open();
    this.storeIdentity = this.backendState.storeIdentity;
  }

  /**
   * 结构化日志面；装配没装时是 `undefined`（DB 观测退化成什么都不记）。
   * @returns 日志面或 `undefined`。
   */
  private get structured(): StructuredLogger | undefined {
    return isLogger(this.structuredProvided) ? this.structuredProvided : undefined;
  }

  /**
   * 库的观察层：装了日志面就包一层（开关归装配），没装就原样返回。
   * @param database - 刚打开的库。
   * @returns 同一接口的库（可能被包了一层）。
   */
  private observed(database: Database): Database {
    const logger = this.structured;
    return logger === undefined ? database : observedDatabase(database, logger);
  }

  protected backendConfig(): BackendConfig {
    if (this.config.type === "postgres") {
      return {
        type: "postgres",
        connectionString: this.config.connectionString,
        ...(this.config.schema === undefined ? {} : { schema: this.config.schema }),
        decorate: (database) => this.observed(database),
        warn: (message) => this.logger.warn(message),
      };
    }
    return {
      type: "sqlite",
      path: this.config.path ?? join(this.appEnv.values.dataDir, "sessions", "sessions.sqlite"),
      journalMode: this.config.journalMode ?? "wal",
      busyTimeout: this.config.busyTimeout ?? DEFAULT_BUSY_TIMEOUT_MS,
      decorate: (database) => this.observed(database),
      warn: (message) => this.logger.warn(message),
    };
  }

  protected async drainLiveWrites(): Promise<unknown[]> {
    const failures: unknown[] = [];
    for (const session of this.sessions.list()) {
      try {
        await this.sessions.flush(session);
      } catch (error: unknown) {
        failures.push(error);
      }
    }
    try {
      await this.tracker.flushAll();
    } catch (error: unknown) {
      failures.push(...(error instanceof AggregateError ? error.errors : [error]));
    }
    return failures;
  }

  protected backendOf(): Backend {
    if (this.backendState === undefined) throw new Error("session-rdb: backend 还没打开");
    return this.backendState;
  }

  protected readPath(): ReturnType<typeof createReadPath> {
    if (this.readPathState === undefined) throw new Error("session-rdb: 读路径还没装配");
    return this.readPathState;
  }

  protected writePath(): ReturnType<typeof createWritePath> {
    if (this.writePathState === undefined) throw new Error("session-rdb: 写路径还没装配");
    return this.writePathState;
  }

  protected hostOf(): RdbStoreHost {
    if (this.host === undefined) throw new Error("session-rdb: 宿主端口还没装配");
    return this.host;
  }

  protected async shutdown(): Promise<void> {
    await this.opened.catch(() => undefined);
    await this.tracker.closeAll();
    if (this.backendState !== undefined) await this.backendState.close();
  }

  protected rowRevision(row: SessionRow): SessionPersistenceRevision {
    return SessionPersistenceRevision(
      `${this.storeIdentity}:incarnation:${row.fIncarnation}:revision:${row.fRevision}`,
    );
  }
}

// 冷会话写回的一条：按 `keptLength + 序号` 编号、时间取写回时刻。形状走与读路径**同一个**守卫
// （`isStoredEvent`）：写回到库里的必须是一条盘上事件，核不过就 fail loud。
function storedSuffixEvent(event: ReplayRangeEvent, seq: number, time: number): SessionEvent {
  const raw = {
    type: event.type,
    seq,
    time,
    data: event.data,
    ...(event.ignorable === true ? { ignorable: true } : {}),
    ...(event.surfaceOp === undefined ? {} : { surfaceOp: event.surfaceOp }),
    ...(event.sourceEventSeqs === undefined ? {} : { sourceEventSeqs: event.sourceEventSeqs }),
  };
  if (!isStoredEvent(raw)) {
    throw new Error(
      "session-rdb: replay range event " + event.type + " is not a storable session event",
    );
  }
  return raw;
}
