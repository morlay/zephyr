// 库层面的迁移状态：页面据此提示「还有历史会话没建索引」。
//
// 迁移现在都在打开路径上跑完（首次升级可能慢），所以账本里通常没有待办：`pendingMigrations` 只
// 统计离线迁移（现在一条都没有，留着给将来「不能挂启动」的迁移）；`unmigratedSessions` 是派生数据
// 没建全时的兜底判据（打开中途失败 / 旧库的异常会话）。
import { E, type Database } from "@morlay/zephyr-rdb";
import { events, sessionEvents, sessionTurns, sessions } from "../entities/index.ts";
import { schemaMigrations } from "@morlay/zephyr-rdb";
import type { Migration } from "@morlay/zephyr-rdb";
import {
  SCHEMA_VERSION,
  VACUUM_MIN_FREELIST_RATIO,
  VACUUM_MIN_RECLAIMABLE_BYTES,
} from "../version.ts";

/**
 * 「有 turn/start 事件、但回合表里没有行」的会话数：这才是「这个会话还没被迁移过」。
 *
 * 两个坑（真机上都踩过）：
 * 1. 判据不能只看「turns 空 + 桥接行非空」——**空会话**（只有 permission/preset、sandbox/mode 这类 config
 *    事件，一条回合都没有）本来就没有回合行，那是**正确结果**；把它报成「未建索引」就是一个永远不会消失的
 *    假告警（真库上 12 个）。
 * 2. 认回合要用 f_type = turn/start，不能用 f_kind = turn：后者会把「只有 turn/end、没有 turn/start」的
 *    异常会话也算进来（真库上 2 个）。
 * @param rdb - 执行面。
 * @returns 会话数。
 */
export async function countUnmigratedSessions(rdb: Database): Promise<number> {
  const sessionRows = sessions.table(rdb);
  const links = sessionEvents.table(rdb);
  const eventsTable = events.table(rdb);
  const turns = sessionTurns.table(rdb);
  let total = 0;
  for await (const row of sessionRows
    .select({ id: sessionRows.f_session_id })
    .where(
      E.and(
        E.not(
          E.exists(
            turns
              .select({ one: turns.f_turn_no })
              .where(E.eq(turns.f_session_id, sessionRows.f_session_id))
              .toFragment(),
          ),
        ),
        E.exists(
          links
            .select({ one: links.f_sequence })
            .where(
              E.and(
                E.eq(links.f_session_id, sessionRows.f_session_id),
                // 按**活行**判：被 rewind 撤空的会话不该继续算「未迁移」。
                E.eq(links.f_deleted_at, 0),
                E.exists(
                  eventsTable
                    .select({ one: eventsTable.f_event_id })
                    .where(
                      E.and(
                        E.eq(eventsTable.f_event_id, links.f_event_id),
                        E.eq(eventsTable.f_type, "turn/start"),
                      ),
                    )
                    .toFragment(),
                ),
              ),
            )
            .toFragment(),
        ),
      ),
    )) {
    void row;
    total += 1;
  }
  return total;
}

/**
 * 还没执行的离线迁移条数（账本里没有的那些）。
 * @param rdb - 执行面。
 * @param migrations - 迁移清单。
 * @returns 待办条数。
 */
export async function countPendingMigrations(
  rdb: Database,
  migrations: readonly Migration[],
): Promise<number> {
  const offline = migrations.filter((migration) => migration.offline === true);
  if (offline.length === 0) return 0;
  const ledger = schemaMigrations.table(rdb);
  const applied = new Set<string>();
  for await (const row of ledger.select({ id: ledger.f_id })) applied.add(row.id);
  return offline.filter((migration) => !applied.has(migration.id)).length;
}

/**
 * 结构版本（SQLite `PRAGMA user_version`；PG 读库身份的注释）。
 * @param rdb - 执行面。
 * @returns 版本号；读不到给 0。
 */
export async function schemaVersionOf(rdb: Database): Promise<number> {
  const stored = await rdb.readIdentity();
  return stored?.version ?? 0;
}

/**
 * 可回收空间的判据：空闲页占比 ≥ 10% 或可回收字节 ≥ 500 MB（两个阈值取或）。
 * @param values - `freelist_count` / `page_count` / `page_size`（`backend.reclaimable()` 给的那三格）。
 * @returns 值不值得压缩。
 */
export function vacuumRecommendedOf(values: {
  readonly reclaimableBytes: number;
  readonly pageCount: number;
  readonly pageSize: number;
  readonly freelistCount: number;
}): boolean {
  if (values.reclaimableBytes >= VACUUM_MIN_RECLAIMABLE_BYTES) return true;
  if (values.pageCount <= 0) return false;
  return values.freelistCount / values.pageCount >= VACUUM_MIN_FREELIST_RATIO;
}

/** 库层面的状态（`sessionAdmin/libraryStatus` 的返回值）：页面据此显示 banner 与压缩入口。 */
export interface LibraryStatus {
  readonly schemaVersion: number;
  readonly expectedSchemaVersion: number;
  readonly pendingMigrations: number;
  readonly unmigratedSessions: number;
  readonly reclaimableBytes?: number;
  readonly vacuumRecommended: boolean;
}

/**
 * 一次算齐库层面的状态。
 * @param rdb - 执行面。
 * @param migrations - 迁移清单（算待办用）。
 * @param reclaimable - `backend.reclaimable()` 的结果（PG 为 undefined）。
 * @returns 状态。
 */
export async function libraryStatusOf(
  rdb: Database,
  migrations: readonly Migration[],
  reclaimable: {
    readonly reclaimableBytes: number;
    readonly pageCount: number;
    readonly pageSize: number;
    readonly freelistCount: number;
  } | undefined,
): Promise<LibraryStatus> {
  return {
    schemaVersion: await schemaVersionOf(rdb),
    expectedSchemaVersion: SCHEMA_VERSION,
    pendingMigrations: await countPendingMigrations(rdb, migrations),
    unmigratedSessions: await countUnmigratedSessions(rdb),
    ...(reclaimable === undefined ? {} : { reclaimableBytes: reclaimable.reclaimableBytes }),
    vacuumRecommended: reclaimable === undefined ? false : vacuumRecommendedOf(reclaimable),
  };
}
