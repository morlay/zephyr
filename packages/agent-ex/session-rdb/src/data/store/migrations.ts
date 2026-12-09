import { E, defineTable, type Migration } from "@morlay/zephyr-rdb";
import { sessions } from "../entities/index.ts";
import {
  migrateLegacyDomainStorage,
  type LegacyLinkRow,
  type LegacyScheduleRow,
  type LegacyWorkspaceRow,
  type LegacyWorkspaceStateRow,
} from "./legacy-domain-migration.ts";
import { createStorageRepository } from "./storage-repository.ts";
import { backfillSegments } from "./segment-backfill.ts";
import { backfillSessionTurns } from "./session-turns.ts";
import { moveDomainStorage } from "./domain-storage-migration.ts";
import { identifyLegacyForks } from "./legacy-forks.ts";
import { dropLegacyTables } from "./legacy-tables.ts";
import { reconcileWorkspaceRegistry } from "./workspace-documents.ts";
import { backfillAttachmentRefs } from "./attachments.ts";
import { dropForeignKeys } from "./drop-foreign-keys.ts";

// 旧语义表的定义：只用于读（旧表保留可回退，这里不改它们）。列名与当年的 DDL 一致。
const legacyWorkspaces = defineTable({
  name: "t_workspaces",
  columns: {
    f_workspace_id: { type: "text", primaryKey: true },
    f_path: { type: "text" },
    f_title: { type: "text" },
    f_created_at: { type: "text" },
    f_updated_at: { type: "text" },
    f_position: { type: "integer" },
  },
});

const legacyLinks = defineTable({
  name: "t_workspace_sessions",
  columns: {
    f_workspace_id: { type: "text" },
    f_session_id: { type: "text" },
    f_position: { type: "integer" },
  },
});

const legacyWorkspaceState = defineTable({
  name: "t_workspace_state",
  columns: {
    f_singleton: { type: "integer", primaryKey: true },
    f_initialized: { type: "integer" },
    f_pending_operation: { type: "text" },
    f_pending_workspace_id: { type: "text" },
  },
});

const legacyScheduleTasks = defineTable({
  name: "t_schedule_tasks",
  columns: {
    f_id: { type: "text", primaryKey: true },
    f_session_id: { type: "text" },
    f_status: { type: "text" },
    f_record: { type: "text" },
    f_last_delivery: { type: "text" },
    f_delivery_history: { type: "text" },
  },
});

const legacyGlobals = defineTable({
  name: "t_storage_globals",
  columns: {
    f_domain: { type: "text", primaryKey: true },
    f_value: { type: "text" },
  },
});

/** 迁移的告警出口（`warn` 缺省不报；降级清单由迁移自己交回，用例可以断言）。 */
export interface SessionMigrationOptions {
  readonly warn?: (message: string) => void;
}

/**
 * 会话库的数据迁移清单（顺序 = `id` 字典序；数据迁移一律 `offline: true`，由「数据整理」触发）。
 *
 * 打开库只做结构对齐 + 一条「有 N 项待执行」的 warn，不搬数据（见
 * `.agents/designs/20261209-结构迁移与版本.md`）。旧表保留可回退；是否搬过由 `t_schema_migrations` 账本决定。
 * @param options - 降级告警出口。
 * @returns 迁移清单。
 */
export function sessionMigrations(options: SessionMigrationOptions = {}): readonly Migration[] {
  // 显式标注数组类型：`.sort()` 会丢掉字面量的上下文类型（`offline: true` 与 `tx` 的推断都靠它）。
  const list: Migration[] = [
    // 历史库去外键：外键在本仓已不支持（`zephyr-rdb` 拒绝表定义里的 references、SQLite 也不再开启检查）。
    // 百万行表的原地重建是分钟级动作，所以标 `offline`：打开库时只提示，`sessionAdmin/organize` 里显式跑。
    {
      id: "20261209-drop-foreign-keys",
      offline: true,
      up: async (tx) => {
        // 只在**确有外键**的库上重建：这条迁移是历史包袱，现代库扫一遍元数据就结束（与行数无关）。
        // 一个表都没动就返回 false（不记账）——下次整理再扫一遍，成本只是每表一次元数据查询。
        const changed = await dropForeignKeys(tx);
        if (changed > 0) {
          options.warn?.("去外键：重建了 " + String(changed) + " 张表");
        }
        return changed > 0;
      },
    },
    // 压缩段：老库按已有 `compaction/summary` 事件补段（表本身由 catalog 建，这一步只补数据）。
    // 与写路径同一事务口径（回填与读写切换都在迁移事务里）；幂等靠 `insertIgnore` + `f_segment_id IS NULL`。
    // 它也是**数据迁移**：按设计一律离线（打开库只提示，不搬数据）。
    {
      id: "20261202-compact-segments",
      offline: true,
      up: async (tx) => {
        await backfillSegments(tx);
      },
    },
    // 回合：老库没有回合行，按 `turn/start` / `turn/end` 事件补出来（fork 的切点只读它定）。
    // 数据迁移不在打开路径上：登记为离线，由「会话管理 → 数据整理」触发（见
    // `.agents/designs/20261209-结构迁移与版本.md`）。幂等：已有行的会话跳过、插入 DO NOTHING。
    {
      id: "20261209-session-turns",
      offline: true,
      up: async (tx) => {
        const { filled, total } = await backfillSessionTurns(tx);
        if (total > 0) {
          options.warn?.(
            "回合回填：已处理 " + String(filled) + "/" + String(total) + " 个会话（重跑只做剩下的那些）",
          );
        }
        // 一个会话都没填（库里没有带回合的会话）：不记账，下次整理再试。
        return filled > 0;
      },
    },
    // 旧 fork 识别：v3 的 fork 把父会话的前缀复制进了子会话，这一步认回父会话（继承行 + 零复制），
    // 认不出就退化为独立会话（不丢数据）。排在回合回填**之后**（id 按字典序执行，`s` < `v`）：
    // 那时父会话的回合行已在，`copyTurnPrefix` 才复制得动那些前缀回合。
    {
      id: "20261209-v4-legacy-forks",
      offline: true,
      up: async (tx) => {
        const report = await identifyLegacyForks(
          tx,
          options.warn === undefined ? {} : { warn: options.warn },
        );
        if (report.degraded.length > 0) {
          options.warn?.(
            "旧 fork 识别：有 " +
              String(report.degraded.length) +
              " 个子会话找不到父会话，已按独立会话处理（数据没丢）",
          );
        }
      },
    },
    // 域存储换形状（`t_storage_records` / `t_storage_units` / `t_session_projcache_row` →
    // `units` / `unit_globals` / `u_<unit>_<table>`）：与其它数据迁移同一条口径，不在打开路径上跑。
    // 幂等：每一条都是「旧里有的、新里没有的才补」，重跑安全。没有旧表时也记账——否则每次打开都会
    // 提示一条永远跑不完的待办。
    {
      id: "20261209-domain-storage-shape",
      offline: true,
      up: async (tx) => await moveDomainStorage(tx),
    },
    // 旧语义表 → 通用域存储：同样是数据迁移，一律离线（打开库不该因为库大就卡住）。
    {
      id: "20261028-legacy-domain-storage",
      offline: true,
      up: async (tx) => {
        // 旧表不存在（新库 / 还没升到这一版）：这次不搬、也不记账，以后真出现旧表还会再试。
        const objects = new Set(await tx.objectNames());
        if (!objects.has(legacyWorkspaces.name)) return false;

        const workspaces: LegacyWorkspaceRow[] = [];
        if (objects.has(legacyWorkspaces.name)) {
          const table = tx.table(legacyWorkspaces);
          for await (const row of table.select({
            id: table.f_workspace_id,
            path: table.f_path,
            title: table.f_title,
            createdAt: table.f_created_at,
            updatedAt: table.f_updated_at,
            position: table.f_position,
          })) {
            workspaces.push({
              id: String(row.id),
              path: row.path ?? "",
              title: row.title ?? "",
              createdAt: row.createdAt ?? "",
              updatedAt: row.updatedAt ?? "",
              position: row.position ?? 0,
            });
          }
        }

        const links: LegacyLinkRow[] = [];
        if (objects.has(legacyLinks.name)) {
          const table = tx.table(legacyLinks);
          for await (const row of table.select({
            workspaceId: table.f_workspace_id,
            sessionId: table.f_session_id,
            position: table.f_position,
          })) {
            links.push({
              workspaceId: String(row.workspaceId),
              sessionId: String(row.sessionId),
              position: row.position ?? 0,
            });
          }
        }

        let state: LegacyWorkspaceStateRow | undefined;
        if (objects.has(legacyWorkspaceState.name)) {
          const table = tx.table(legacyWorkspaceState);
          for await (const row of table
            .select({
              initialized: table.f_initialized,
              pendingOperation: table.f_pending_operation,
              pendingWorkspaceId: table.f_pending_workspace_id,
            })
            .where(E.eq(table.f_singleton, 1))
            .limit(1)) {
            state = {
              initialized: row.initialized ?? 0,
              pendingOperation: row.pendingOperation,
              pendingWorkspaceId: row.pendingWorkspaceId,
            };
          }
        }

        const tasks: LegacyScheduleRow[] = [];
        if (objects.has(legacyScheduleTasks.name)) {
          const table = tx.table(legacyScheduleTasks);
          for await (const row of table.select({
            id: table.f_id,
            sessionId: table.f_session_id,
            status: table.f_status,
            record: table.f_record,
            lastDelivery: table.f_last_delivery,
            deliveryHistory: table.f_delivery_history,
          })) {
            tasks.push({
              id: String(row.id),
              sessionId: row.sessionId ?? "",
              status: row.status ?? "",
              record: row.record ?? "",
              lastDelivery: row.lastDelivery,
              deliveryHistory: row.deliveryHistory,
            });
          }
        }

        const globals: Array<{ domain: string; value: unknown }> = [];
        if (objects.has(legacyGlobals.name)) {
          const table = tx.table(legacyGlobals);
          for await (const row of table.select({
            domain: table.f_domain,
            value: table.f_value,
          })) {
            globals.push({ domain: String(row.domain), value: JSON.parse(String(row.value)) });
          }
        }

        const sessionRows = sessions.table(tx);
        const archived: string[] = [];
        for await (const row of sessionRows
          .select({ id: sessionRows.f_session_id })
          .where(E.isNotNull(sessionRows.f_archived_at))
          .orderBy(sessionRows.f_archived_at)) {
          archived.push(row.id);
        }
        const pinned: Array<{ id: string; seq: number }> = [];
        for await (const row of sessionRows
          .select({ id: sessionRows.f_session_id, seq: sessionRows.f_pinned_seq })
          .where(E.isNotNull(sessionRows.f_pinned_seq))
          .orderBy(sessionRows.f_pinned_seq)) {
          pinned.push({ id: row.id, seq: Number(row.seq) });
        }

        // 迁移已经在一个事务里：仓储的写用直通（不再 BEGIN），否则会变成嵌套事务。
        const storage = createStorageRepository({
          database: tx,
          writeAtomically: async (fn) => await fn(tx),
        });
        await migrateLegacyDomainStorage(
          { workspaces, links, state, archived, pinned, tasks, globals },
          storage,
        );
        // 搬完了：记账（返回 `false` 的那一支是「旧表不存在，这次别记账」）。
        return true;
      },
    },
    // v4 收尾：删旧表 + 对账 + 把结构版本写成 4。
    // 它必须排在**所有**数据搬迁之后：`t_storage_records` / `t_workspaces` 等在那些迁移里还要读。
    // 清单在这里按 id 字典序返回（`runOfflineMigrations` 对数组是按数组顺序跑的），这条因此排最后。
    {
      id: "20261210-v4-cleanup",
      offline: true,
      up: async (tx) => {
        await dropLegacyTables(tx);
      },
    },
    // workspace 域自洽（两个搬移来源合并之后）：同一 path 只留一条文档（`sessionIds` 并进去）、
    // registry order 覆盖全部文档且原顺序不动、幂等。id 取 20261211：排在所有搬移与收尾之后。
    // 附件引用索引的回填：老库没有索引，扫一遍带 `attachment` 的事件补出来（离线、幂等）。
    // 它同时是附件回收的**门槛**：账本里没有这条，回收就是空操作（没有索引的差集会把在用的图片删掉）。
    {
      id: "20261212-attachment-refs-backfill",
      offline: true,
      up: async (tx) => {
        const { scanned, written } = await backfillAttachmentRefs(tx);
        if (scanned > 0) {
          options.warn?.(
            "附件引用索引：扫描 " +
              String(scanned) +
              " 行带 attachment 的事件，写入 " +
              String(written) +
              " 条引用（重跑靠主键 DO NOTHING，不重复）",
          );
        }
      },
    },
    {
      id: "20261211-v4-workspace-registry",
      offline: true,
      up: async (tx) => {
        const { added, merged } = await reconcileWorkspaceRegistry(tx);
        if (merged.length > 0) {
          options.warn?.(
            "workspace 域：合并了 " + String(merged.length) + " 条重复目录的文档",
          );
        }
        if (added.length > 0) {
          options.warn?.(
            "workspace 域：把 " + String(added.length) + " 个文档补进了 registry order",
          );
        }
      },
    },
  ];
  return list.sort((left, right) => left.id.localeCompare(right.id));
}
