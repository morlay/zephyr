// 投影检查点（`sessionProjectionCache`）的 RDB 实现：检查点归 **storage 域的 `session_projcache`**
// （per-record：一个会话一条记录，value 是整份检查点行表），不再有会话库自己的表。
//
// 从源包 `session-rdb/src/storage-takeover/projection-cache.ts` 搬来，只换装配写法（`@Injectable` +
// `inject`）：库句柄从会话持久化那一行取（`storageRepository()`），KV 域与检查点行必须同一个库。
//
// 0.3.0 起检查点是 **State Map 的行**（上游 `CheckpointRows`：`键 → {ver, seq, val}`），不再是本包自己的
// `ProjectionCheckpoint`：写路径按 `session.readonlyView().getStates()` 落行，读路径只交原始行
// （`checkpointRowsFor` / `checkpointRowsForHeader`）——解码与视图归上游 `sessionData` +
// `sessionProjections.getProjectionsFromCache`，本实现不再自己跑 `view` / 折日志。
//
// 没有攒批参数：检查点按「与已落库那行相比是否有变化」决定写不写，与事件条数 / 时间无关。
import {
  SessionLogOffset,
  type CheckpointRows,
  type SessionHeader,
  type SessionId,
} from "@morlay/dsh-session/contract";
import type { ReadonlySessionData, Session } from "@morlay/dsh-session/contract";
import { isProjectionCheckpoint } from "./checkpoint-shape.ts";
import { SessionProjectionCache, Sessions } from "@morlay/dsh-session/contract";
import { SessionEvents } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import {
  inject,
  Injectable,
  Logger,
  type Context,
  type OnDispose,
  type OnInit,
} from "@morlay/zephyr";
import { asRdbStore } from "@morlay/session-rdb/contract";
import type { CheckpointIdentity, StorageRepository, StoredProjcacheEntry } from "@morlay/session-rdb/contract";

/** 服务名（上游按驼峰读；`@Injectable({ name })` 的别名就是它）。 */
export const SESSION_PROJECTION_CACHE_SERVICE = "sessionProjectionCache";

// 一份检查点的键 → 行：行是上游 `CheckpointRows` 的元素（`{ver, seq, val}`），写入前还要 detach 一次。
type RowTable = Record<string, CheckpointRows[string]>;

type CurrentCheckpointIdentity = CheckpointIdentity & {
  formatVersion: number;
  isSeeded: boolean;
  inheritedEventCount: number;
};

// header 能证明的生命周期身份（header-only 匹配口径）。
type LifecycleIdentity = CheckpointIdentity & {
  formatVersion: number;
  isSeeded: boolean;
};
/**
 * 投影检查点服务：写路径按「检查点是否有变化」增量写回，读路径交**进程内镜像**的行表
 * （与已落库状态同源），撤回按新水位截断。
 *
 * 构造期不碰库：`onInit` 才等持久化就绪、开库、清掉水位早于已落库日志的检查点行。
 */
@Injectable({ name: SESSION_PROJECTION_CACHE_SERVICE })
export class SessionProjectionCacheRdb implements SessionProjectionCache, OnInit, OnDispose {
  private readonly persistence = inject(SessionPersistence);

  private readonly sessions = inject(Sessions);

  private readonly logger = inject(Logger);

  /**
   * 上游按形状读的攒批参数：RDB 版按「检查点有没有变」写，不按条数 / 时间攒批，这两个值不参与决策。
   */
  readonly config = { writeEveryEvents: 0, writeIntervalMs: 0 };

  private readonly records = new Map<SessionId, StoredProjcacheEntry>();

  // 同一 tick 内的事件合并成一次「落库 + 检查点比对」，这不是攒批：flush 之后事件已经在库里。
  private readonly queued = new Set<SessionId>();

  private repository: StorageRepository | undefined;

  /**
   * 会话的生命周期事件：声明成字段，装配时框架对每个 `EventEmitter` 字段调 `onInit(ctx)`。
   *
   * 事件名与参数表都在这三个类里（与上游 `ctx.emit("session/event", …)` 同名），这里不再裸写字符串。
   */
  private readonly eventAppended$ = new SessionEvents.SessionEvent();

  private readonly sessionCreated$ = new SessionEvents.SessionCreated();

  private readonly sessionDisposed$ = new SessionEvents.SessionDisposed();

  /** 写路径的三条订阅（`onDispose` 里收回：它们挂在本应用 ctx 上，不随行自动清）。 */
  private readonly writePathStops: (() => boolean)[] = [];

  private disposed = false;

  async onInit(_ctx: Context): Promise<void> {
    const store = asRdbStore(this.persistence);
    let repository: StorageRepository;
    try {
      await store.ready;
      repository = await store.storageRepository();
    } catch (error: unknown) {
      // 坏库 / 身份不符不该让**装配**失败（那一行自己的读会报错）：缓存是派生数据，关掉它只是让冷读
      // 多 fold 一段日志。与 `SessionPersistenceRdb.onInit`「坏库不该让装配失败」同一口径。
      this.logger.warn(
        "session projection cache: session store is not ready, checkpoint cache stays off: " +
          (error instanceof Error ? error.message : String(error)),
      );
      return;
    }
    this.repository = repository;

    // 空库没有可清的行：一次读就够（共用同一个库文件的并发实例不该在装配期抢写锁）。
    let entries = await repository.loadProjcache();
    if (entries.length > 0) {
      const pruned = await repository.pruneStaleProjcache();
      if (pruned > 0) {
        this.logger.info(
          "session projection cache: pruned stale checkpoint(s) for " +
            String(pruned) +
            " session(s)",
        );
        entries = await repository.loadProjcache();
      }
    }
    for (const entry of entries) {
      this.records.set(entry.sessionId, entry);
    }
    this.installWritePath();
  }

  onDispose(): void {
    this.disposed = true;
    this.queued.clear();
    for (const stop of this.writePathStops.splice(0)) stop();
  }

  private lookup(id: SessionId): StoredProjcacheEntry | undefined {
    return this.records.get(id);
  }

  private recordFor(
    id: SessionId,
    expected: CurrentCheckpointIdentity,
  ): StoredProjcacheEntry | undefined {
    const record = this.lookup(id);
    if (record === undefined) return undefined;
    return identityMatches(record.identity, expected) ? record : undefined;
  }

  /**
   * 能接上这份数据的行：会话 id 的记录，身份必须带上它的生命周期与**精确的继承切点**。
   *
   * 上游读模式的 `ctx.sessionData.open` 会用它在折叠前种下各行；身份不符就是不相关的日志。
   * @param data - 已打开的数据面（header 与继承切点就是它的身份见证）。
   * @returns 行表；没有记录或身份不符时 `undefined`。
   */
  checkpointRowsFor(data: ReadonlySessionData): CheckpointRows | undefined {
    return this.recordFor(data.header.id, identityOf(data.header, data.inheritedEventCount))?.rows;
  }

  /**
   * 只凭 header 能认领的行（零 I/O 读）：记录的生命周期身份与 header 一致，格式版本取它自己的
   * （`acceptLowerFormatVersion: true` 时也接受更低的），更高的一律不给。继承切点不比对——同一格式
   * 世代内它在 fork 时就固定了，区分不了别的生命周期，而且这些行不会拿去种折叠。
   * @param header - 会话 header（唯一的身份见证）。
   * @param options - 是否接受更低格式版本写下的记录。
   * @returns 行表；没有记录或身份不符时 `undefined`。
   */
  checkpointRowsForHeader(
    header: SessionHeader,
    options?: { readonly acceptLowerFormatVersion?: boolean },
  ): CheckpointRows | undefined {
    const record = this.lookup(header.id);
    if (record === undefined) return undefined;
    const expected = lifecycleIdentityOf(header);
    const accepted =
      options?.acceptLowerFormatVersion === true
        ? lowerOrCurrentLifecycleMatches(record.identity, expected)
        : currentLifecycleMatches(record.identity, expected);
    return accepted ? record.rows : undefined;
  }

  async write(session: Session): Promise<void> {
    // 行就是 State Map 的当前状态：每个带 `stateVersion` 的键一行（`val` 是纯 JSON 的 state）。
    const states = session.readonlyView().getStates();
    const rows: RowTable = {};
    for (const [key, meta] of Object.entries(states.meta)) {
      // 没登记持久化形态的键没有行。
      if (meta.stateVersion === undefined) continue;
      rows[key] = { ver: meta.stateVersion, seq: meta.seq, val: states.states[key] };
    }
    // 先比差异，**有变化才碰 SQLite**：没变化直接返回，既不写检查点、也不推上游 flush
    //（事件落库的主节奏是上游 handle 的批量窗口，逐条 flush 会把写放大到每秒数十次）。
    const previous = this.lookup(session.id)?.rows;
    if (previous !== undefined && sameCheckpoint(previous, rows)) return;

    if (this.sessions.get(session.id) === session) {
      // 检查点是内存 log 的快照：先把 live 事件落库再写检查点，但 **flush 失败不该阻断检查点**——
      // 否则撤回后缓存会停在旧水位，读路径一直显示撤回前的数据（要重启实例才从库里重新加载）。
      // flush 失败本身由上游记账，这里只补一条 warn。
      try {
        await this.sessions.flush(session);
      } catch (error: unknown) {
        this.logger.warn(
          'session projection cache: flush before checkpoint for "' +
            session.id +
            '" failed (checkpoint still written from the in-memory log): ' +
            (error instanceof Error ? error.message : String(error)),
        );
      }
    }

    const changed = changedRows(previous, rows);
    const removedKeys = Object.keys(previous ?? {}).filter((key) => rows[key] === undefined);
    await this.patch(
      session.id,
      identityOf(session.header, session.inheritedEventCount),
      changed,
      removedKeys,
    );
  }

  // 增量写回：只 upsert 变化的行、删掉消失的 key，其余行不碰（整份删重插是纯写放大）。
  private async patch(
    id: SessionId,
    identity: CheckpointIdentity,
    changed: CheckpointRows,
    removedKeys: readonly string[],
  ): Promise<void> {
    const repository = this.requireRepository();
    const detachedChanged = detachJson(changed);
    await repository.patchProjcache(id, detachedChanged, removedKeys);

    const merged: RowTable = {};
    const previous = this.records.get(id)?.rows;
    if (previous !== undefined) Object.assign(merged, previous);
    Object.assign(merged, detachedChanged);
    for (const key of removedKeys) delete merged[key];
    this.records.set(id, { sessionId: id, identity, rows: merged });
  }

  // rewind 后 head 回退：把水位超出新 head 的投影单元丢弃，保留仍在截断前缀内的行。
  // 这是零 I/O 读的更新（不 fold 日志）：下次零 I/O 读拿到的是截断后的水位，而不是旧值。
  async truncateTo(
    meta: SessionHeader,
    inheritedEventCount: SessionLogOffset,
    headSeq: number,
  ): Promise<void> {
    const identity = identityOf(meta, inheritedEventCount);
    const record = this.recordFor(meta.id, identity);
    if (record === undefined) return;
    const rows = Object.fromEntries(
      Object.entries(record.rows).filter(([, row]) => row.seq <= headSeq),
    );
    await this.put(meta.id, identity, rows);
  }

  private installWritePath(): void {
    this.writePathStops.push(
      this.eventAppended$.on((session) => {
        this.scheduleWrite(session, "event");
      }),
      this.sessionCreated$.on((session) => {
        void this.flushSoft(session, "create");
      }),
      this.sessionDisposed$.on((session) => {
        void this.flushSoft(session, "detach");
        this.queued.delete(session.id);
      }),
    );
  }

  // 同一 tick 的多条事件合成一次：flush 一次、checkpoint 取一次、diff 一次。
  // 落库时机不再取决于事件条数或定时器——事件一到就写库，检查点则只在真的变了才写。
  private scheduleWrite(session: Session, trigger: string): void {
    if (this.queued.has(session.id)) return;
    this.queued.add(session.id);
    queueMicrotask(() => {
      this.queued.delete(session.id);
      if (this.disposed) return;
      void this.flushSoft(session, trigger);
    });
  }

  private async flushSoft(session: Session, trigger: string): Promise<void> {
    try {
      await this.write(session);
    } catch (error: unknown) {
      this.logger.warn(
        "session projection cache: " +
          trigger +
          ' write for "' +
          session.id +
          '" failed (cache stays stale): ' +
          String(error),
      );
    }
  }

  private async put(
    id: SessionId,
    identity: CheckpointIdentity,
    rows: CheckpointRows,
  ): Promise<void> {
    const repository = this.requireRepository();
    const detached = detachJson(rows);

    await repository.putProjcache(id, detached);
    this.records.set(id, { sessionId: id, identity, rows: detached });
  }

  private requireRepository(): StorageRepository {
    if (this.repository === undefined) {
      throw new Error("session projection cache is not initialized");
    }
    return this.repository;
  }
}

// 「有没有变化」的判据：逐行比 `ver` 与 `val`，**不比 `seq`**。`seq` 是「最后折入的事件」水位，
// 上游投影对每个事件都会推进它（哪怕 apply 返回同一份 state），拿它当判据等于每个事件都写一次。
// 值没变就跳过写回：读侧仍会从旧水位重放那几条事件，得到同样的值——缓存要的是「值对不对」，
// 不是「水位最新」。`val` 是纯 JSON（写入前已 detach），逐键序列化比较即可。
function sameRow(before: CheckpointRows[string], after: CheckpointRows[string]): boolean {
  return before.ver === after.ver && JSON.stringify(before.val) === JSON.stringify(after.val);
}

// 只挑出真的变了的行：写库只碰这些行，其余行原样留在库里（不删不重插）。
function changedRows(previous: CheckpointRows | undefined, next: RowTable): RowTable {
  const changed: RowTable = {};
  for (const [key, row] of Object.entries(next)) {
    const before = previous?.[key];
    if (before === undefined || !sameRow(before, row)) changed[key] = row;
  }
  return changed;
}

function sameCheckpoint(previous: CheckpointRows, next: RowTable): boolean {
  const keys = Object.keys(next);
  if (keys.length !== Object.keys(previous).length) return false;
  for (const key of keys) {
    const before = previous[key];
    const after = next[key];
    if (before === undefined || after === undefined) return false;
    if (!sameRow(before, after)) return false;
  }
  return true;
}

function detachJson(rows: CheckpointRows): CheckpointRows {
  let text: string | undefined;
  try {
    text = JSON.stringify(rows);
  } catch (error) {
    throw new TypeError(
      "projection checkpoint is not losslessly JSON-serializable: " + String(error),
      { cause: error },
    );
  }
  if (text === undefined) {
    throw new TypeError("projection checkpoint is not losslessly JSON-serializable");
  }
  // 上面刚用 `JSON.stringify` 证过它能无损往返：认回来的是同一份检查点；形状对不上说明往返不保真。
  const parsed: unknown = JSON.parse(text);
  if (!isProjectionCheckpoint(parsed)) {
    throw new TypeError("projection checkpoint did not round-trip through JSON");
  }
  return parsed;
}

// header 能证明的生命周期身份（不含 inherited cut）：header-only 读只比对它。
function lifecycleIdentityOf(header: SessionHeader): LifecycleIdentity {
  return {
    formatVersion: header.version,
    createdAt: header.createdAt,
    ...(header.cwd === undefined ? {} : { cwd: header.cwd }),
    isSeeded: header.isSeeded,
  };
}

function identityOf(
  header: SessionHeader,
  inheritedEventCount: SessionLogOffset,
): CurrentCheckpointIdentity {
  const cut = SessionLogOffset(inheritedEventCount);
  if (!header.isSeeded && cut !== 0) {
    throw new Error("unseeded projection-cache identity inherited event count must be 0");
  }
  return {
    formatVersion: header.version,
    createdAt: header.createdAt,
    ...(header.cwd === undefined ? {} : { cwd: header.cwd }),
    isSeeded: header.isSeeded,
    inheritedEventCount: cut,
  };
}

// 能种下这次折叠的记录：同一格式世代、同一生命周期、同一继承切点。
function identityMatches(stored: CheckpointIdentity, expected: CurrentCheckpointIdentity): boolean {
  return (
    currentLifecycleMatches(stored, expected) &&
    (stored.inheritedEventCount ?? 0) === expected.inheritedEventCount
  );
}

// 只凭 header 的匹配口径：格式世代必须一致（缺席的世代证不了折叠语义，一律不认）。
function currentLifecycleMatches(
  stored: CheckpointIdentity,
  expected: LifecycleIdentity,
): boolean {
  return (
    stored.formatVersion === expected.formatVersion && lifecycleIdentityMatches(stored, expected)
  );
}

// 接受 header 的格式版本或更低的：缺席的世代算更低；更高的一律不认。
function lowerOrCurrentLifecycleMatches(
  stored: CheckpointIdentity,
  expected: LifecycleIdentity,
): boolean {
  const lowerOrCurrent =
    stored.formatVersion === undefined || stored.formatVersion <= expected.formatVersion;
  return lowerOrCurrent && lifecycleIdentityMatches(stored, expected);
}

function lifecycleIdentityMatches(
  stored: CheckpointIdentity,
  expected: LifecycleIdentity,
): boolean {
  // header-only 读的匹配口径：只看 formatVersion 与生命周期字段，**不比对 inherited cut**（那个只有写路径与
  // 读模式的开库用得上）。
  return (
    stored.createdAt === expected.createdAt &&
    stored.cwd === expected.cwd &&
    (stored.isSeeded ?? false) === expected.isSeeded
  );
}
