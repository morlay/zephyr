// 观测租约交出去的只读数据面：日志就是父观测**已经读好的**那份（`ObserveCacheDeps.loadLog` / `loadLogWindow`
// 的结果），只有 `fork` 要落到数据面。
//
// 为什么不再直接交 `ReadonlyArraySessionData`：上游 `session/fork`
// （vendor/…/api/session-controller/src/commands.ts:300）取的是
// `(await ctx.sessionQuery.observeSession(id)).data.fork(childId, { at })`，而数组实现的 `fork` 恒抛
// `SESSION_DATA_SERVICE_UNAVAILABLE`（vendor/…/core/session-data/src/data-array.ts:86）——分叉在观测面就断了，
// 子会话根本不会被造出来。
//
// 为什么不在观测时 `sessionData.open(id, { mode: "read" })`：那条路要把整段日志从库里再读一遍
// （上游 session-data-persisted 的 `openRead` 必调 `handle.read(0)`），而观测已经把日志读在内存里了。
// 于是 fork 的成本只有「一次子会话的写」：前缀是 `buildForkCreation` 在内存里切片出的种子
// （切点前缀 + 继承标记 + 悬空回合的合成闭合），不产生任何额外读。
//
// **为什么自己落库、不走 `sessionData.create`**：上游那条路会对同一份日志再跑一遍
// `validateSessionLog(..., "shared-frozen")`——结构校验 + 逐事件的 surface replay（19693 条实测数秒）。
// 这份前缀来自**已存储、已被上游校验过**的父会话日志（观测读的就是它），重放一遍是把同一份事实算第二次。
// 这里保留便宜的结构校验（`checkSessionLog`）与继承标记，把切点之后的续写批次交给持久化面
// （`parentSource` = 共享的父前缀 `endSeq` + `continuation`），再由本包的写实现按前缀共享落库
// （见 `data/store/write-path.ts` 的 `createFork`）。
//
// 为什么是**继承** `ReadonlyArraySessionData` / `ArraySessionData` 而不是手工委托：只读面按构造与数组实现同一份
// （`snapshotEvents` / `eventAt` / `evaluateState` 不会漏委托、也不会各自漂）。
import {
  appendInheritedSeedMarker,
  ArraySessionData,
  ReadonlyArraySessionData,
  buildForkCreation,
  checkSessionLog,
  detachedSessionDataBinding,
  sessionDataBindingOf,
} from "@morlay/dsh-session";
import type { SessionDataBinding } from "@morlay/dsh-session";
import {
  SessionLogOffset,
  type ReadonlySessionData,
  type SessionData,
  type SessionForkOptions,
  type SessionId,
} from "@morlay/dsh-session/contract";
import type { SessionHandle, SessionPersistence } from "@morlay/dsh-session-persistence/contract";

/** 一条会话日志：观测已读好的那份（与 `ReadonlyArraySessionData` 的构造入参同一形状）。 */
type ObservedLog = ConstructorParameters<typeof ReadonlyArraySessionData>[0];

/** `checkSessionLog` 交回的日志（可写数据面的构造入参）。 */
type ValidatedLog = ReturnType<typeof checkSessionLog>;

/** 数据面服务（`ctx.sessionData` 那一行）；缺席时 `fork` 退回数组实现的行为（上游的 `HarnessError`）。 */
export type SessionDataSource = () => SessionData | undefined;

/** fork 落库要的两格：数据面服务（判在不在）与持久化面（真正写）。 */
export interface ForkDeps {
  readonly sessionData: SessionDataSource;
  readonly persistence: () => SessionPersistence;
}

/**
 * 数据面要绑的那一格服务（0.3.0 起 State Map 归 `sessionData`）。
 *
 * 有已挂载的那份就绑活的：投影折叠读的正是它的 State Map，绑别的读出来永远是空的。
 * 没有时（只做回放校验、不读投影）绑能力层那格不 serve 状态的。
 * @param deps - 观测的数据面端口。
 * @returns 数据面构造的第二参。
 */
function bindingOf(deps: ForkDeps): SessionDataBinding {
  const service = deps.sessionData();
  return service === undefined ? detachedSessionDataBinding() : sessionDataBindingOf(service);
}

/**
 * 把观测日志包成一份**只读数据面**，只补上 `fork`。
 * @param log - 观测已读好的会话日志（header / 继承切点 / 事件）。
 * @param deps - 数据面服务与持久化面。
 * @returns 只读数据面（`SessionObservation.data`）。
 */
export function observedSessionDataOf(log: ObservedLog, deps: ForkDeps): ReadonlySessionData {
  return new ObservedSessionData(log, deps);
}

class ObservedSessionData extends ReadonlyArraySessionData {
  constructor(
    log: ObservedLog,
    private readonly deps: ForkDeps,
  ) {
    super(log, bindingOf(deps));
  }

  // 上游的 `SessionForkError`（切点无效）与 `HarnessError`（数据面缺席）都原样抛出，不折成别的形状。
  override async fork(
    childId: SessionId,
    options: SessionForkOptions,
  ): ReturnType<ReadonlyArraySessionData["fork"]> {
    if (this.deps.sessionData() === undefined) return await super.fork(childId, options);
    return await forkedDataOf(this, childId, options, this.deps);
  }
}

/**
 * fork 出来的可写数据面：事件在内存里，句柄负责把**切点之后**的新事件落库（前缀的共享由写路径做）。
 *
 * `flush` / `close` 与上游 `PersistedSessionData` 同一口径：只补写句柄还没收到的后缀，串行执行。
 */
class ForkedSessionData extends ArraySessionData {
  private storedCount: number;
  private queue: Promise<void> = Promise.resolve();
  private closing: Promise<void> | undefined;

  constructor(
    log: ValidatedLog,
    private readonly handle: SessionHandle,
    private readonly deps: ForkDeps,
  ) {
    super(log, bindingOf(deps));
    // 建子会话时整段日志已经交给持久化面（前缀共享 + 切点之后新写），所以全部算「已存」。
    this.storedCount = log.events.length;
  }

  override flush(): Promise<void> {
    return this.serial(async () => {
      const suffix = await this.readEvents(SessionLogOffset(this.storedCount));
      if (suffix.length > 0) await this.handle.append(suffix);
      this.storedCount += suffix.length;
    });
  }

  override close(): Promise<void> {
    return (this.closing ??= this.serial(() => this.handle.close()));
  }

  override async fork(
    childId: SessionId,
    options: SessionForkOptions,
  ): ReturnType<ArraySessionData["fork"]> {
    return await forkedDataOf(this, childId, options, this.deps);
  }

  /** 按调用顺序串行：flush 与 close 不能互相插队（同一个写句柄）。 */
  private serial(operation: () => Promise<void>): Promise<void> {
    const run = this.queue.then(operation);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

/**
 * 从任意数据面派生一条子会话：结构校验 + 继承标记 + 落库（前缀共享），**不做 surface replay**。
 * @param source - 源数据面（观测切面或另一个 fork 出来的子会话）。
 * @param childId - 子会话身份。
 * @param options - 切点与子会话头字段。
 * @param deps - 持久化面。
 * @returns 可写的子数据面。
 */
async function forkedDataOf(
  source: ReadonlySessionData,
  childId: SessionId,
  options: SessionForkOptions,
  deps: ForkDeps,
): ReturnType<ReadonlyArraySessionData["fork"]> {
  const creation = buildForkCreation(source, childId, options);
  const log = checkSessionLog(
    creation.header.id,
    creation.header,
    creation.options.seed,
    creation.options.inheritedEventCount,
    "shared-frozen",
  );
  appendInheritedSeedMarker(log);
  const parent = creation.options.parentSource;
  const handle = await deps.persistence().create(log.header, {
    inheritedEventCount: log.inheritedEventCount,
    ...(parent === undefined
      ? {}
      : {
          parentSource: {
            sessionId: parent.sessionId,
            endSeq: parent.endSeq,
            continuation: log.events.slice(Number(parent.endSeq)),
          },
        }),
  });
  return new ForkedSessionData(log, handle, deps);
}
