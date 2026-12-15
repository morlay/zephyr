// 浏览器侧的「同步配置」字段桩：上游 0.2.3 起 client 插件的 `Config` 字段由 Host 同步下来
// （`SyncedConfigRef` = 可 `get()` 的 volatile + 可订阅的快照），构造/apply 时按名读。
//
// 本仓没有那条 Host 同步通道：装配时给每个字段一个**恒为未配置**的引用，上游对"没配"本来就有兜底。
// 这一段随 UI 机制走（`shortcuts` / `contextMenus` 两行要它）。

/** 一个同步配置字段的最小实现。 */
export interface FixedSyncedRef<T = undefined> {
  get(): T;
  getSnapshot(): T;
  subscribe(fn: () => void): () => void;
}

/**
 * 造一个同步配置字段的桩。
 * @param value - 该字段的常量值。
 * @returns 该字段的引用。
 */
export function fixedSyncedRef<T = undefined>(value?: T): FixedSyncedRef<T | undefined> {
  return {
    get: () => value,
    getSnapshot: () => value,
    subscribe: () => () => {},
  };
}

/**
 * 按字段名造一份"都没有配置"的同步配置。
 * @param names - 上游 `Config` 里的 volatile 字段名。
 * @returns 每个字段一个 `fixedSyncedRef(undefined)`。
 */
export function fixedSyncedConfig(
  names: readonly string[],
): Record<string, FixedSyncedRef<unknown>> {
  return Object.fromEntries(names.map((name) => [name, fixedSyncedRef()]));
}
