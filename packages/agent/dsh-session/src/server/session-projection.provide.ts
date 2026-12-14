import { provide } from "@morlay/zephyr";
import { SessionProjectionStoreDefault } from "@morlay/dsh-session";
import { SessionStatsDefault } from "@morlay/dsh-session";

/**
 * 会话投影：`SessionControllerHost` 建 agent 前的 `Session` 观测来源。
 *
 * **要 `sessionData` 那一行在场**（`provideSession()` 里就带）：上游 `SessionProjectionRegistry` 的
 * `inject` 声明里有 `sessionData`，State Map 归它。适配行已经把这条边声明成注入（见
 * `src/session-projection-store.service.ts`），装配器会按依赖序把数据面排在前面；清单里缺那一行则是
 * 装配期报「没有提供者：sessionData」。
 */
// 投影注册表在前，投影单元（`sessionStats`）在后：后者在 `apply` 里就 `register`。
export const provideSessionProjection = provide([
  SessionProjectionStoreDefault,
  SessionStatsDefault,
]);
