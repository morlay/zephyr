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
import { normalizeParentSessionColumn } from "./parent-session-not-null.ts";
import { backfillAttachmentRefsByEvent } from "./attachment-refs-by-event.ts";
import { applyRewindSchema } from "./rewind-schema.ts";
import { backfillTitleLower } from "./title-lower-backfill.ts";

// 旧语义表的定义：只用于读（旧表保留可回退，这里不改它们）。列名与当年的 DDL 一致。
const legacyWorkspaces = defineTable({
  name: "t_workspaces",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    f_workspace_id: { type: "text", notNull: true, unique: true },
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
    f_id: { type: "serial", primaryKey: true },
    f_workspace_id: { type: "text", notNull: true },
    f_session_id: { type: "text", notNull: true },
    f_position: { type: "integer" },
  },
  uniques: {
    membership: { columns: ["f_workspace_id", "f_session_id"] },
  },
});

export const legacyWorkspaceState = defineTable({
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

export const legacyWorkspaceTables = [legacyWorkspaces, legacyLinks, legacyWorkspaceState] as const;
export const legacyOptionalTables = [legacyScheduleTasks, legacyGlobals] as const;

export const LEGACY_DOMAIN_MIGRATION = "20261028-legacy-domain-storage";

/** 迁移的告警出口（`warn` 缺省不报；降级清单由迁移自己交回，用例可以断言）。 */
export interface SessionMigrationOptions {
  readonly warn?: (message: string) => void;
}

/**
 * 会话库的数据迁移清单（顺序 = `id` 字典序）。
 *
 * **全部在打开路径上跑**（打开时、storage 域第一次 `open` 之前）：读路径假定表结构与派生数据已经
 * 是最终形状——留下任何一条不跑，都可能让启动校验拒绝（例如 workspace 的 registry order），或让读者
 * 看到半迁移的库。代价是升级后的**首次**打开要等迁移跑完（大库分钟级），之后由账本跳过。
 * 「数据整理」不再跑迁移：它只做回收 / 统计重建 / 压缩这些维护动作。
 * 旧表保留可回退；是否搬过由 `t_schema_migrations` 账本决定。
 * @param options - 降级告警出口。
 * @returns 迁移清单。
 */
export function sessionMigrations(options: SessionMigrationOptions = {}): readonly Migration[] {
  // 显式标注数组类型：`.sort()` 会丢掉字面量的上下文类型（`tx` 的推断靠它）。
  const list: Migration[] = [
    // 历史库去外键：外键在本仓已不支持（`zephyr-rdb` 拒绝表定义里的 references、SQLite 也不再开启检查）。
    // 百万行表的原地重建是分钟级动作，但只能一次性做：打开时跑完（升级后的首次启动会慢）。
    {
      id: "20261209-drop-foreign-keys",
      up: async (tx) => {
        // 只在**确有外键**的库上重建：这条迁移是历史包袱，现代库扫一遍元数据就结束（与行数无关）。
        // 扫完就记账：表定义里不会再有外键（`zephyr-rdb` 拒绝），不必每次打开都重扫。
        const changed = await dropForeignKeys(tx);
        if (changed > 0) {
          options.warn?.("去外键：重建了 " + String(changed) + " 张表");
        }
      },
    },
    // parent 列改 `NOT NULL DEFAULT ''`（空串 = 没有父）+ 它的索引：孤儿判据与「子会话」查询都直接按原值比，
    // 不再靠 NULL 猜。SQLite 只能原地重建（几百行），PG 直接改列；已合规的库跳过。
    {
      id: "20261213-sessions-parent-not-null",
      up: async (tx) => {
        const changed = await normalizeParentSessionColumn(tx);
        if (changed) options.warn?.("会话表：f_parent_session 已改成 NOT NULL DEFAULT ''");
      },
    },
    // rewind（就地截断）+ 软删：**结构**（桥接表的 `f_deleted_at` 与三元唯一约束、继承表的 `f_upto_event_id`
    // 列）由 `ensureSchema` 从表定义算，它排在所有迁移之前；这条只把切点事件 id 回填进继承行。
    //
    // **留在打开路径**（不登记 offline）：回填是逐条继承行的小事（真机 4 条），而读路径要靠这个 id 判
    // 「父的前缀到底覆盖到哪」——留到 organize 太晚。幂等判据是「还有没有没盖章的继承行」（见实现）。
    {
      id: "20261214-rewind-soft-delete",
      up: async (tx) => {
        const changed = await applyRewindSchema(tx, options);
        if (changed) options.warn?.("会话继承：切点事件 id 已回填");
      },
    },
    // 附件引用改按**事件**归属（老库是「会话 + seq」）：老形状整表重建 + 回填。
    // 不改的后果是「删一个会话把别的会话还在用的图从磁盘删掉」——v4 的删除不删事件行与桥接行。
    {
      id: "20261214-attachment-refs-by-event",
      up: async (tx) => {
        // 老形状的表已经在 `open.ts` 的 `dropLegacyAttachmentRefs` 里删掉了（必须早于结构对齐，理由见那个文件），
        // 新表由 `ensureSchema` 按定义建好；这一步只负责按事件重扫一遍补引用（幂等，重跑只补差额）。
        const { written } = await backfillAttachmentRefsByEvent(tx);
        if (written > 0) {
          options.warn?.("附件引用：按事件归属回填 " + String(written) + " 条引用");
        }
      },
    },
    // 压缩段：老库按已有 `compaction/summary` 事件补段（表本身由 catalog 建，这一步只补数据）。
    // 与写路径同一事务口径（回填与读写切换都在迁移事务里）；幂等靠 `insertIgnore` + `f_segment_id IS NULL`。
    {
      id: "20261202-compact-segments",
      up: async (tx) => {
        await backfillSegments(tx);
      },
    },
    // 回合：老库没有回合行，按 `turn/start` / `turn/end` 事件补出来（fork 的切点只读它定）。
    // 打开时跑：fork 的切点读它，半迁移的库会让 fork 切错。幂等：已有行的会话跳过、插入 DO NOTHING。
    {
      id: "20261209-session-turns",
      up: async (tx) => {
        const { filled, total } = await backfillSessionTurns(tx);
        if (total > 0) {
          options.warn?.(
            "回合回填：已处理 " +
              String(filled) +
              "/" +
              String(total) +
              " 个会话（重跑只做剩下的那些）",
          );
        }
        // 扫完就记账：空会话（只有 config 事件）本来就没有回合行，它们不是「没搬完」。
      },
    },
    // 旧 fork 识别：v3 的 fork 把父会话的前缀复制进了子会话，这一步认回父会话（继承行 + 零复制），
    // 认不出就退化为独立会话（不丢数据）。排在回合回填**之后**（id 按字典序执行，`s` < `v`）：
    // 那时父会话的回合行已在，`copyTurnPrefix` 才复制得动那些前缀回合。
    {
      id: "20261209-v4-legacy-forks",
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
    // `units` / `unit_globals` / `u_<unit>_<table>`）：**启动前提**。域数据只在打开路径上搬得了，
    // 因为 storage 域第一次 `open` 时就要读新形状——搬晚了就是「域数据不可见」或直接启动校验失败。
    // 它只碰域记录（与库里的会话日志行数无关），所以留在打开路径上不算「因为库大就卡住」。
    // 幂等：每一条都是「旧里有的、新里没有的才补」，重跑安全。没有旧表时返回 `false` 不记账——
    // 每次打开只多一次 `objectNames`，等旧表真出现再搬。
    {
      id: "20261209-domain-storage-shape",
      up: async (tx) => await moveDomainStorage(tx),
    },
    // 旧语义表 → 通用域存储：**启动前提**（与上一条同一理由）。workspace 域在 storage 打开时就要
    // 读到文档与 global，而这里的两步（旧语义表 + 上一条的 `t_storage_records`）各写一份，顺序
    // 又由 id 决定——所以对账必须排在它们之后（见下面 `20261211-v4-workspace-registry`）。
    {
      id: LEGACY_DOMAIN_MIGRATION,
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
              id: row.id,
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
              workspaceId: row.workspaceId,
              sessionId: row.sessionId,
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
    // （对账只要求搬迁已记账；后面的 workspace 对账 / 附件索引都不读旧表，排在它后面无妨。）
    {
      id: "20261210-v4-cleanup",
      up: async (tx) => {
        await dropLegacyTables(tx);
      },
    },
    // 附件引用索引的回填：老库没有索引，扫一遍带 `attachment` 的事件补出来（打开时跑、幂等）。
    // 它同时是附件回收的**门槛**：账本里没有这条，回收就是空操作（没有索引的差集会把在用的图片删掉）。
    {
      id: "20261212-attachment-refs-backfill",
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
    // workspace 域自洽（两个搬移来源合并之后）：同一 path 只留一条文档（`sessionIds` 并进去）、
    // registry order 覆盖全部文档且原顺序不动、幂等。id 取 20261211：排在所有搬移之后。
    // **必须在打开路径上**：上游 `WorkspaceRegistry` 的 `onInit` 会校验这份状态，不自洽就抛错、
    // 整个应用起不来——而「数据整理」入口在应用起来之后才点得到。搬移已在同一个打开事务里跑完，
    // 所以这里看到的就是最终形状；对账之后再记账。
    {
      id: "20261211-v4-workspace-registry",
      up: async (tx) => {
        const { added, merged, reconciled } = await reconcileWorkspaceRegistry(tx);
        if (merged.length > 0) {
          options.warn?.("workspace 域：合并了 " + String(merged.length) + " 条重复目录的文档");
        }
        if (added.length > 0) {
          options.warn?.(
            "workspace 域：把 " + String(added.length) + " 个文档补进了 registry order",
          );
        }
        // 库里还没有 workspace 域时不算「跑过」：等域真的被写过、文档出现之后再对一次账。
        return reconciled;
      },
    },
    // 标题搜索键 `f_title_lower`（写时归一）的回填：老库的 `f_title` 已有，新列由 `ensureSchema` 加上。
    // 打开时跑：列表搜索与行投影都读新列；幂等判据是「还有没有 `f_title` 有值而 `f_title_lower` 为空的行」。
    {
      id: "20261222-title-lower-backfill",
      up: async (tx) => {
        const { written } = await backfillTitleLower(tx);
        if (written > 0) {
          options.warn?.("会话表：标题搜索键回填 " + String(written) + " 条");
        }
      },
    },
  ];
  return list.sort((left, right) => left.id.localeCompare(right.id));
}
