import { provide } from "@morlay/zephyr";
import { SessionDataDefault, SessionStoreDefault } from "@morlay/dsh-session";

/**
 * 会话存储（真 store）：`get` / `list` 都从这里来。
 *
 * `SessionDataDefault`（`ctx.sessionData`）在同一份清单里：上游 0.2.3 起造会话要经它
 * （`AgentLoopService.create` → `ctx.sessionData.create(...)`），store 不再自己造数据。
 */
export const provideSession = provide([SessionDataDefault, SessionStoreDefault]);
