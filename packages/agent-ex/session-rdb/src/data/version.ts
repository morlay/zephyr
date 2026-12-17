import { identityFingerprint } from "@morlay/zephyr-rdb";

/**
 * 库结构版本（写入 SQLite 的 `user_version` / PostgreSQL 的 schema 注释）。
 *
 * `3` = 旧结构（可读；打开时会跑完全部迁移，并在收尾那一步写成 4）；`4` = 已迁移。
 * **迁移收尾会写它**（`data/store/legacy-tables.ts`）：升级后的第一次成功打开即 4；打开路径的
 * 其它步骤（结构对齐、域迁移）不碰它，所以第一次打开中途失败时库里仍是 3（下次重试）。
 */
export const SCHEMA_VERSION = 4;

/**
 * 本构建还能打开的旧结构版本：`3` 只会在「升级后第一次打开还没走到迁移收尾」时见到——
 * 那条路径会把全部迁移跑完再写 4。
 *
 * 不在这张表里的版本一律拒绝打开（`SESSION_STORAGE_INCOMPATIBLE`）。
 */
export const READABLE_SCHEMA_VERSIONS: readonly number[] = [3, SCHEMA_VERSION];

/**
 * 这个结构版本能不能被本构建打开（含「可读但待迁移」的旧版本）。
 * @param version - 库里读到的结构版本。
 * @returns 能打开为 `true`。
 */
export function isReadableSchemaVersion(version: number): boolean {
  return READABLE_SCHEMA_VERSIONS.includes(version);
}

/** 本库的库身份名（rdbkit 把它折成 SQLite 的 application_id / PG 的 schema 注释指纹）。 */
export const SESSION_LIBRARY_NAME = "dsh-session";

/**
 * 库身份的 32 位指纹，**写入值**（SQLite 写在 application_id 上；常量名保留给消费方与用例）。
 *
 * 这是有符号 int32：`PRAGMA application_id` 只收 int32，写成无符号的 4214930297 会被 SQLite
 * 静默写成 0（身份就没了）。读回来的是同一段 32 位的无符号口径，所以比较前一律归一——
 * 见 `store/identity.ts` 的 `normalizeApplicationId`。
 */
export const SESSION_PERSISTENCE_SQLITE_APPLICATION_ID =
  identityFingerprint(SESSION_LIBRARY_NAME) | 0;

/**
 * 本库更早版本写在 `application_id` 上的旧身份：ASCII "DSHP"（`0x44534850` = 1146308688）。
 *
 * 打开时认作**自己的旧库**并就地升级成当前指纹；不认识的 id 仍按 SESSION_STORAGE_INCOMPATIBLE 拒绝。
 */
export const LEGACY_SESSION_PERSISTENCE_SQLITE_APPLICATION_ID = 0x44534850;

/** 事件 `f_data` 的编码（目前只有 JSON）。 */
export const EVENT_ENCODING = "json";

export type JournalMode = "wal" | "delete" | "truncate" | "persist";

/** SQLite 的默认 busy timeout（毫秒）。 */
export const DEFAULT_BUSY_TIMEOUT_MS = 5000;

/**
 * 附件保留期（天）的默认值：`POST /maintenance-jobs` 的附件回收只删早于它的对象。
 *
 * 为什么不是 0：上传完成到事件落库之间有一个窗口，那期间对象「没有引用」是正常的；
 * 7 天给的是「刚被替换掉的图片还可以撤回」的余量。部署值，装配可以覆盖（`RdbConfig.attachmentRetentionDays`）。
 */
export const DEFAULT_ATTACHMENT_RETENTION_DAYS = 7;

/**
 * SQLite 页缓存（KB）的默认值：256 MB。
 *
 * 为什么不是驱动的默认（2 MB）：会话库会长到几个 GB，而一次 fork / 读整段日志要连着碰几千个索引页，
 * 缓存装不下就只能反复从磁盘换入——真机 6.2 GB 库上读 158 MB 的会话日志，冷态 6 s 量级（见
 * `.scratch/session-rdb-v4-实现细节.md` 的实测段）。装配可以覆盖它。
 */
export const DEFAULT_SQLITE_CACHE_SIZE_KB = 262144;

/** SQLite mmap 窗口（字节）：1 GB（SQLite 的上限是 2^31-1；0 关闭，由装配选择）。 */
export const DEFAULT_SQLITE_MMAP_SIZE = 1073741824;
/**
 * 「压缩数据库」的建议阈值（可回收字节）：**500 MB**。
 *
 * 为什么不是 0：VACUUM 在 6 GB 库上是几分钟的动作（还会写出一份等量的 WAL），为了几十 MB 的空闲页跑它
 * 不划算。判据与另一条（空闲页占比）取或：小库看占比、大库看绝对值。
 */
export const VACUUM_MIN_RECLAIMABLE_BYTES = 500 * 1024 * 1024;

/**
 * 「压缩数据库」的建议阈值（空闲页占比）：**10%**。
 *
 * 小库（几十 MB）永远碰不到 500 MB，占比才是它该看的那个数；两个阈值取或，见 `reclaimableBytes` 的用法。
 */
export const VACUUM_MIN_FREELIST_RATIO = 0.1;
