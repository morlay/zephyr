// 投影检查点在库里的落点：它是 **storage 域的 `session_projcache`**（per-record 布局），不是会话库自己的表。
// 一个会话一条记录（key 是会话 id），value 是整份检查点（键 → 行）；物理表由域名与表名算出来
// （`u_session_projcache_sessions`），会话库这边不再有第二份。
//
// 为什么归域：检查点是可丢的派生数据，域层给的是「一条记录一份文档 + 按域盖版本戳」这套语义，
// 与它一模一样；留在会话库里反而是多一套形状（旧表 `t_session_projcache_row` 已删）。

/** 域的名字：存储的 unit 名。 */
export const PROJCACHE_DOMAIN = "session_projcache";

/** 域里的表名：一条记录 = 一个会话的检查点。 */
export const PROJCACHE_TABLE = "sessions";

/** 当前版本（写进 `units` 的就是它）。 */
export const PROJCACHE_VERSION = 7;

/** 历史形状：这些版本的检查点当前的读法读得动（旧文件里 `version: 3`–`6` 的那几代）。 */
export const PROJCACHE_COMPATIBLE_VERSIONS: readonly number[] = [3, 4, 5, 6];
