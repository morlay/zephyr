// 造一条**落盘**的会话：上游 0.2.3 把 `sessions.create(id, { meta, seed })` 换成了数据面三步
// （`sessionData.create` → `Session.fromData` → `enter` / `announce`），`create` / `prepare` 不再在契约面上。
//
// 放在 `/testing` 而不是各 spec 里：`base.ts` 的装配已经把 `sessionData` 行挂上了，用例只需一个动作。
import { Session } from "@morlay/dsh-session";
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
}

/**
 * 造一条已入账的会话（写穿到本包的落盘后端）。
 * @param ctx - 有 `sessionData` 与 `sessions` 两格的 ctx。
 * @param id - 会话 id。
 * @param options - 头信息 / 种子 / 继承切点。
 * @returns 已入账、可写的会话。
 */
export async function createSessionOf<T extends { readonly sessionData: SessionData; readonly sessions: Sessions }>(
  ctx: T,
  id: SessionId,
  options: CreateSessionOptions = {},
): Promise<Session> {
  const data = await ctx.sessionData.create(id, options.meta, {
    ...(options.seed === undefined ? {} : { seed: options.seed }),
    ...(options.inheritedEventCount === undefined ? {} : { inheritedEventCount: options.inheritedEventCount }),
  });
  const session = Session.fromData(data, { mode: "create" });
  ctx.sessions.enter(session);
  ctx.sessions.announce(session);
  return session;
}
