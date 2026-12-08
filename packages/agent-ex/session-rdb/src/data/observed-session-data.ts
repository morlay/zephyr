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
// 为什么是**继承** `ReadonlyArraySessionData` 而不是手工委托：这里只有 `fork` 一处不同，继承让只读面
// 按构造与数组实现同一份（`snapshotEvents` / `eventAt` / `evaluateState` 不会漏委托、也不会各自漂）。
import { ReadonlyArraySessionData, buildForkCreation } from "@morlay/dsh-session";
import type {
  ReadonlySessionData,
  SessionData,
  SessionForkOptions,
  SessionId,
} from "@morlay/dsh-session/contract";

/** 一条会话日志：观测已读好的那份（与 `ReadonlyArraySessionData` 的构造入参同一形状）。 */
type ObservedLog = ConstructorParameters<typeof ReadonlyArraySessionData>[0];

/** 数据面服务（`ctx.sessionData` 那一行）；缺席时 `fork` 退回数组实现的行为（上游的 `HarnessError`）。 */
export type SessionDataSource = () => SessionData | undefined;

/**
 * 把观测日志包成一份**只读数据面**，只补上 `fork`。
 * @param log - 观测已读好的会话日志（header / 继承切点 / 事件）。
 * @param sessionData - 数据面服务。
 * @returns 只读数据面（`SessionObservation.data`）。
 */
export function observedSessionDataOf(
  log: ObservedLog,
  sessionData: SessionDataSource,
): ReadonlySessionData {
  return new ObservedSessionData(log, sessionData);
}

class ObservedSessionData extends ReadonlyArraySessionData {
  constructor(
    log: ObservedLog,
    private readonly sessionData: SessionDataSource,
  ) {
    super(log);
  }

  // 子数据面走**写**路径建（`sessionData.create`）：那一步本来就要发生，这里重算的只是内存里的种子前缀。
  // 上游的 `SessionForkError`（切点无效）与 `HarnessError`（数据面缺席）都原样抛出，不折成别的形状。
  override async fork(
    childId: SessionId,
    options: SessionForkOptions,
  ): ReturnType<ReadonlyArraySessionData["fork"]> {
    const service = this.sessionData();
    if (service === undefined) return await super.fork(childId, options);
    const creation = buildForkCreation(this, childId, options);
    return await service.create(creation.header, creation.options);
  }
}
