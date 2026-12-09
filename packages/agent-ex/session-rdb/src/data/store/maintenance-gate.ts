// 维护门：整理（organize）期间挡住所有写入。
//
// 为什么需要它：`organize` 要清表重建统计、删孤儿行、VACUUM——这些动作要求「没有并发写」。
// 原来的判据是「store 里没有任何写句柄」，但宿主的 agent 在闲置时**不会**释放句柄（页面上切走的会话就是这种），
// 于是整理在真机上**永远**被自己人挡住（`SESSION_ORGANIZE_LIVE`）。
//
// 现在的口径：写者可以闲置，但不能与整理同时写——`appendBatch` 等写入口在维护期间挂起，整理结束放行。
// 闲置句柄因此不再妨碍整理，也不需要把用户的会话拆掉（切回来仍是同一个 agent）。
export interface MaintenanceGate {
  /** 进入维护：之后到达的写请求开始排队（已在途的写不受影响）。 */
  enter(): void;
  /** 结束维护并放行排队的写请求（幂等：重复调用不会多放行）。 */
  leave(): void;
  /** 当前在维护就等到放行；不在维护时立即返回。 */
  wait(): Promise<void>;
}

/**
 * 造一个维护门。
 * @returns 维护门。
 */
export function createMaintenanceGate(): MaintenanceGate {
  let depth = 0;
  let release: (() => void) | undefined;
  let pending: Promise<void> | undefined;
  return {
    enter(): void {
      depth += 1;
      pending ??= new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    leave(): void {
      if (depth === 0) return;
      depth -= 1;
      if (depth > 0) return;
      const done = release;
      release = undefined;
      pending = undefined;
      done?.();
    },
    async wait(): Promise<void> {
      for (;;) {
        const gate = pending;
        if (gate === undefined) return;
        await gate;
      }
    },
  };
}
