// 造一条**落盘**的会话：上游 0.2.3 把 `sessions.create(id, { meta, seed })` 换成了数据面三步
// （`sessionData.create` / `fork` → `Session.fromData` → `data.flush()` → `enter` / `announce`），
// `create` / `prepare` 不再在契约面上。
//
// `flush()` 这一步不能省：种子前缀（含构造期补的 `session/end-seed`）只有数据的写句柄知道，
// 进入 store 之后的实时事件才由 persist 的 `session/event` 监听逐条写。少了它，库里的会话读出来是空的。
//
// 放在 `/testing` 而不是各 spec 里：`base.ts` 的装配已经把 `sessionData` 行挂上了，用例只需一个动作。
import { Session } from "@morlay/dsh-session";
import { SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionData } from "@morlay/dsh-session/contract";
import type {
  SessionEvent,
  SessionHeaderMeta,
  SessionId,
  SessionLogOffset,
  Sessions,
} from "@morlay/dsh-session/contract";

/** 造会话时可以给的东西（旧 `sessions.create` 的第二参数）。 */
export interface CreateSessionOptions {
  readonly meta?: SessionHeaderMeta;
  readonly seed?: readonly SessionEvent[];
  readonly inheritedEventCount?: SessionLogOffset;
  /**
   * fork 父会话：种子前缀、继承切点与父源由上游数据面的 `fork` 一次算齐
   * （`parentSource` 只在数据面里存在，手拼 `seed` 造不出可落库的子会话）。
   */
  readonly forkFrom?: Session;
  /** fork 切点（含，即上游的 `at`）；缺省取父会话现存最后一条事件。只在给了 `forkFrom` 时生效。 */
  readonly at?: SessionSeq;
}

/**
 * 造一条已入账的会话（写穿到本包的落盘后端）。
 * @param ctx - 有 `sessionData` 与 `sessions` 两格的 ctx。
 * @param id - 会话 id。
 * @param options - 头信息 / 种子 / 继承切点 / fork 父会话与切点。
 * @returns 已入账、可写的会话。
 */
export async function createSessionOf<T extends { readonly sessionData: SessionData; readonly sessions: Sessions }>(
  ctx: T,
  id: SessionId,
  options: CreateSessionOptions = {},
): Promise<Session> {
  const data =
    options.forkFrom === undefined
      ? await ctx.sessionData.create(id, options.meta, {
          ...(options.seed === undefined ? {} : { seed: options.seed }),
          ...(options.inheritedEventCount === undefined
            ? {}
            : { inheritedEventCount: options.inheritedEventCount }),
        })
      : await options.forkFrom.readonlyView().fork(id, {
          at: options.at ?? SessionSeq(options.forkFrom.seq - 1),
          ...(options.meta === undefined ? {} : { meta: options.meta }),
        });
  // 投影解释器按 store 登记的那一份传进去：`Session` 在构造时就要用它折消息（缺了会在 append
  // 需要投影的事件时抛「requires a message projection」）。
  const session = Session.fromData(data, {
    mode: "create",
    projections: ctx.sessions.messageProjections,
  });
  await data.flush();
  ctx.sessions.enter(session);
  ctx.sessions.announce(session);
  return session;
}
