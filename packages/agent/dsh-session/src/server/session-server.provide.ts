import { provide, type ProviderFeature, type ProviderList } from "@morlay/zephyr";
import { provideSession } from "./session.provide.ts";
import { provideSessionProjection } from "./session-projection.provide.ts";
import { provideSessionProjectionCache } from "./session-projection-cache.provide.ts";
import { provideSessionQuerySqlite } from "./session-query.provide.ts";
import { provideSessionSearchSqlite } from "./session-search.provide.ts";
import { provideTokenMeter } from "./token-meter.provide.ts";

/**
 * 会话数据面的**整入口**（装配面用它写一行）：store + 数据面 + 投影 + 投影检查点（KV 版）+ 查询（sqlite 版）+
 * 全文检索（sqlite 版）+ 计量。
 *
 * 「不同主题」的分段入口仍各自导出（`provideSession` / `provideSessionProjection` / …）：
 * 别的域的最小装配按主题取一件，不必背上整份数据面。两条路都成立，差别只在**取多少**。
 *
 * 换实现的部署用 feature 剔或改：
 * - 落盘换 RDB 时 `without(SessionQuerySqlite)` + `without(SessionProjectionCacheDefault)`（同库同事务那两行由
 *   `@morlay/session-rdb` 的 `provideBetterSessionServer()` 接管）；检索若也换实现，同样用 `without(SessionSearchSqlite)` 剔掉；
 * - 装配面已单独装过某一行（例如 `SessionDataDefault`），再装整入口会撞名，用 `without` 剔掉那一条。
 * @param features - 清单变换（`without` / `configure`）。
 * @returns provider 清单。
 */
export function provideSessionServer(...features: ProviderFeature[]): ProviderList {
  return provide([
    ...provideSession(),
    ...provideSessionProjection(),
    ...provideSessionProjectionCache(),
    ...provideSessionQuerySqlite(),
    // 全文检索（上游 0.4 的 `ctx.sessionSearch`，sqlite 实现）：它读 `ctx.sessionPersistence`，与查询同一份落盘。
    ...provideSessionSearchSqlite(),
    ...provideTokenMeter(),
  ])(...features);
}
