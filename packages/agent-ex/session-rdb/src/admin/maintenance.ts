// 管理面的运维动作：删除会话（含派生状态重算）、整理（孤儿回收 + 统计重建 + VACUUM）、归档集合。
//
// 判据：删除与整理都先排水、再判有没有运行中的写者，拒绝比猜安全（派生表可销毁重建）。
import { SessionId as toSessionId, type SessionId } from "@morlay/dsh-session/contract";
import type { Sessions } from "@morlay/dsh-session/contract";
import type { Span } from "@morlay/zephyr-log";
import type { Backend } from "../data/backend.ts";
import type { RdbBackendTracker } from "../data/store/handles.ts";
import { SessionStoreError, throwIfCancelled } from "../data/errors.ts";
import { referencedAttachmentIds } from "../data/store/attachments.ts";
import { materializePrefix, pruneBridgeRowsBatch } from "../data/store/inheritance.ts";
import { collectOrphansBatch } from "../data/store/session-ops.ts";
import { rebuildStatsBatch, dropOrphanStats } from "../data/store/stats-rebuild.ts";
import { recordOrganizeBatch, recordOrganizeStop } from "../data/store/organize-runs.ts";
import { events, sessionEvents, sessionInheritance } from "../data/entities/index.ts";
import { assertPrefixComplete } from "../data/store/prefix-completeness.ts";
import { collectOrphanAttachments as collectOrphanAttachmentsOnDisk } from "../data/store/attachments-gc.ts";
import { schemaMigrations } from "@morlay/zephyr-rdb";
import { E } from "@morlay/zephyr-rdb";
import type { MaintenanceGate } from "../data/store/maintenance-gate.ts";
import { repairDerivations, type DerivationRepairReport } from "./consistency.ts";
import { runOfflineMigrations, type Database } from "@morlay/zephyr-rdb";
import { sessionMigrations } from "../data/store/migrations.ts";

// 整理各步的批大小（每批一个事务）：几百行的量级——既让进度可见，也不给 SQLite 的绑定参数上限制造压力。
const SESSION_BATCH = 200;
const BRIDGE_SESSION_BATCH = 200;
const EVENT_BATCH = 400;
const STATS_SESSION_BATCH = 200;

// 每批之间**让出事件循环**：SQLite 是 `node:sqlite` 的同步 API，一批在跑就阻塞主线程——让出之后
// HTTP、`organizeStatus` 轮询与页面渲染能挤进来（这不是并发，但足以解决「页面卡死」）。
/** 阶段内进度：当前阶段处理到多少 / 共多少（每批一次，不是每步一次）。 */
export interface OrganizeProgress {
  readonly stage: "sessions" | "prune" | "events" | "stats";
  readonly done: number;
  readonly total: number;
}

type ProgressSink = (progress: OrganizeProgress) => void;

async function yieldToLoop(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

// 附件回填那条离线迁移的 id：回收拿它当「索引可信」的门槛（回填没跑完，差集没有意义）。
const ATTACHMENT_BACKFILL_ID = "20261212-attachment-refs-backfill";

/**
 * 附件回填跑过没有（迁移账本里那一条在不在）。
 * @param database - 执行面。
 * @returns 跑过为 true。
 */
async function backfilled(database: Database): Promise<boolean> {
  const ledger = schemaMigrations.table(database);
  for await (const row of ledger
    .select({ id: ledger.f_id })
    .where(E.eq(ledger.f_id, ATTACHMENT_BACKFILL_ID))) {
    void row;
    return true;
  }
  return false;
}

/** 运维动作要的端口：只碰后端、句柄账本与归档面。 */
export interface MaintenanceDeps {
  ready(): Promise<void>;
  backend(): Backend;
  readonly tracker: RdbBackendTracker;
  sessions(): Sessions;
  /** live 路由的记账回收（会话删除 / 孤儿回收时）。 */
  forgetLive(id: SessionId): void;
  /**
   * 这个会话的落盘表示变了（上游 `session-persistence/flush` 的记账点）：删除提交之后记一笔。
   * 合窗与发射归持久化行（`notifyFlushed` / `drainFlushed`），运维动作只管报。
   */
  notifyFlushed(id: SessionId): void;
  drainLiveWrites(): Promise<unknown[]>;
  /** 维护门：整理期间挡住写（见 `data/store/maintenance-gate.ts`）。 */
  maintenance: MaintenanceGate;
  stopAgent(id: SessionId): Promise<void>;
  // 整理的分步进度走 info（用户在生产上「以为卡死」就是缺这几条）；失败面仍走 warn。
  logger(): { warn(message: string): void; info(message: string): void };
  /** 附件目录（`<数据根>/attachments/v1`）：回收只在这里删文件。 */
  attachmentsRoot(): string;
  /** 附件保留期（毫秒）：比它新的对象一律不动（部署值，默认 7 天）。 */
  attachmentRetentionMs(): number;
  /**
   * 给一段运维动作开一个 span（装配给了跨度面才有；没给就直通）。
   *
   * 端口而不是直接 import：这层不认识 Tracer，装不装归装配。
   */
  span<T>(name: string, run: (span: Span) => Promise<T>): Promise<T>;
}

/**
 * 运维动作：删除、整理、孤儿回收、VACUUM 与归档集合。
 * @param deps - 数据面与管理面的端口。
 * @returns 管理面方法（门面逐个转发）。
 */
export function createMaintenance(deps: MaintenanceDeps) {
  return {
    async deleteSession(id: string, signal?: AbortSignal): Promise<void> {
      await deps.span("session.delete", async (span) => {
        span.setAttribute("session.id", id);
        await this.deleteSessionWithRepair(id, signal);
      });
    },

    /**
     * 删除会话，并把删除之后派生状态的重算结果一并交回。
     *
     * 会话行与桥接行已经在事务里删掉了：重算失败不回滚它，但也不能只落一条 warn——失败留下的漂移
     * 正是 checkConsistency 报的那几种（统计行还在、用量引用标记还指着已删会话）。
     * @param id - 会话 id。
     * @param signal - 取消信号。
     * @returns 删掉的会话 id，与两步重算（统计行 / 用量引用标记）的结果。
     */
    async deleteSessionWithRepair(
      id: string,
      signal?: AbortSignal,
    ): Promise<{ readonly sessionId: string; readonly repair: DerivationRepairReport }> {
      const sessionId = toSessionId(id);
      signal?.throwIfAborted();
      await deps.ready();
      signal?.throwIfAborted();
      const row = await deps.backend().reads.getSession(sessionId);
      if (row === undefined) {
        throw new SessionStoreError("SESSION_NOT_FOUND", "session " + id + " not found");
      }
      // 未归档的会话默认删不掉（它可能还有内容）。**例外：一条 `turn/start` 都没有的会话是空会话**
      // ——新建之后什么都没做的那个，删它没有内容可丢。这条是前端「切走时清空会话」的服务端兜底：
      // 即使前端判错（比如它以为没发过消息），有回合的会话仍然被拒（错误码不变）。
      if (row.fArchivedAt === null && (await this.hasTurns(sessionId))) {
        throw new SessionStoreError(
          "SESSION_NOT_ARCHIVED",
          "session " + id + " is not archived; only archived sessions can be deleted",
        );
      }
      if (deps.tracker.hasPending(sessionId) || deps.tracker.hasOpenHandle(sessionId)) {
        throw new SessionStoreError(
          "SESSION_LIVE",
          "session " + id + " is live; stop it before deleting",
        );
      }
      const referenced = await deps.backend().transaction((tx) => tx.deleteSession(sessionId));
      deps.forgetLive(sessionId);
      deps.notifyFlushed(sessionId);
      const repair = await this.repairDeletedSession(sessionId, referenced);
      return { sessionId: String(sessionId), repair };
    },

    // 这个会话有没有回合（`turn/start`）：空会话的判据，与「有没有内容」同一件事。
    async hasTurns(sessionId: Parameters<typeof deps.tracker.hasPending>[0]): Promise<boolean> {
      const table = sessionEvents.table(deps.backend().database);
      const eventsTable = events.table(deps.backend().database);
      for await (const row of table
        .select({ one: table.f_event_id })
        .join(events, E.eq(eventsTable.f_event_id, table.f_event_id))
        .where(
          E.and(
            E.eq(table.f_session_id, String(sessionId)),
            // 按**活行**判：被 rewind 撤空的会话应当算空会话（否则它删不掉）。
            E.eq(table.f_deleted_at, 0),
            E.eq(eventsTable.f_type, "turn/start"),
          ),
        )
        .limit(1)) {
        void row;
        return true;
      }
      return false;
    },

    // 删除之后的重算：失败进 report（不吞掉，也不打断删除）。
    //
    // 只剩一步：**删除不再删任何事件行**（桥接行与继承行都留给整理），所以「刷新用量引用标记」没有东西
    // 可刷——那些事件行仍被桥接行引用着，标记原样正确。`eventIds` 参数保留是为了调用方的形状不改，
    // 但恒为空（`#deleteSession` 的返回值），这里不再拿它做事。
    async repairDeletedSession(
      sessionId: SessionId,
      eventIds: readonly string[],
    ): Promise<DerivationRepairReport> {
      void eventIds;
      const repair = await repairDerivations([
        {
          step: "session-stats",
          run: () => deps.backend().deleteSessionStats(sessionId),
        },
      ]);
      for (const failure of repair.failures) {
        deps
          .logger()
          .warn(
            "session-rdb: deleted session " +
              String(sessionId) +
              " keeps a stale derivation (" +
              failure.step +
              "): " +
              failure.message,
          );
      }
      return repair;
    },

    /**
     * 整理数据：迁移 → 孤儿回收（会话 / 事件 / 附件）→ 统计重建 → VACUUM。
     *
     * **取消只在起手之前生效**：这几步不是可分段提交的（统计重建是清表再全量回填），跑到一半停下会留下
     * 一张半成品派生表——它可重建，但没人说得清「哪些会话已重算、哪些没动」。所以取消点全在破坏性动作
     * 之前，取消即「一行没动」，没有中途取消。
     *
     * **分步与阶段日志**：每步起止各一条 info（`整理：迁移` / `整理：孤儿回收` / `整理：统计重建` /
     * `整理：VACUUM`），结束那条带耗时与这一步的数字——VACUUM 在 6 GB 库上是分钟级，没有这几条日志
     * 时用户会以为卡死。
     * @param signal - 取消信号（`POST /jobs/{jobId}/cancel` 置位）。
     * @param options - `vacuum: false` 跳过 VACUUM（先看统计与回收结果时用）。
     * @returns 整理的计数与各步耗时。
     */
    async organize(
      signal?: AbortSignal,
      options: {
        readonly vacuum?: boolean;
        /** 阶段内进度（每批一次）：宿主侧拿它更新作业状态里的 `progress`。 */
        readonly onProgress?: ProgressSink;
        /** 这一轮整理的身份（写进回执 `t_organize_runs`；省略时铸 `manual-<ts>`）。 */
        readonly jobId?: string;
        /** 进度出口：每步开始时调一次（异步作业据此回报阶段）。 */
        readonly onStage?: (
          stage:
            | "migrations"
            | "sessions"
            | "materialize"
            | "prune"
            | "events"
            | "attachments"
            | "stats"
            | "checkpoint"
            | "vacuum",
        ) => void;
      } = {},
    ): Promise<{
      orphanSessions: number;
      /** 孤儿候选总数（`orphanSessions` 的分母：分批删的进度靠它）。 */
      orphanSessionCandidates: number;
      /** 其中「因父已删」删掉的 subagent 会话数（含级联，与 `orphanSessions` 相同口径）。 */
      orphanSubagentSessions: number;
      /** 「没有父」（`f_parent_session` 为空串）而**跳过**的 subagent 会话数。 */
      skippedUnknownParent: number;
      orphanEvents: number;
      /** 删掉的附件对象数（对象 + alias；回填完成前恒为 0）。 */
      orphanAttachments: number;
      rebuiltSessions: number;
      /** 各步毫秒（`migrations` / `materialize` / `prune` / `orphans` / `stats` / `checkpoint` / `vacuum`）。 */
      durations: Readonly<Record<string, number>>;
      /** 物化了几条继承（每条前缀补成子会话自己的桥接行）。 */
      materializedSessions: number;
      /** 收掉的桥接行数（没有会话行、也没有继承行引用的那些）。 */
      prunedBridgeRows: number;
      /**
       * 还在等「会话行消失」的软删行（`f_deleted_at > 0`）：整理**不会**收它们。
       *
       * 口径：软删的本意是可恢复，只要会话行还在就一行都不收；同一会话反复编辑会攒着，所以这个数要可见。
       */
      softDeletedPending: number;
    }> {
      // 整理是**一个**运维动作：span 包住排水、回收、重建与 VACUUM，子步骤的查询落在同一条 trace 上。
      return deps.span("session.organize", async () => {
        throwIfCancelled(signal, "SESSION_ORGANIZE_CANCELLED", "organize was cancelled");
        await deps.ready();
        throwIfCancelled(signal, "SESSION_ORGANIZE_CANCELLED", "organize was cancelled");
        // 先排水：live 会话缓冲里的事件还没落库时清表，重算出来的账会把它们算漏。
        for (const failure of await deps.drainLiveWrites()) {
          deps
            .logger()
            .warn("session-rdb: organize drained with a pending write failure: " + String(failure));
        }
        // 停写不变量在 store 自身（不是端点的可选依赖），但口径是「**没有并发写**」而不是「没有写句柄」：
        // 宿主的 agent 在闲置时不会释放写句柄（页面上切走的会话就是这种），拿句柄当判据等于让整理永远被自己人挡住。
        // 真正的危险是「整理跑着的时候有人在写」——那由维护门挡（`enter()` 之后到达的写请求排队）。
        // 这里只拒绝**已经建了但还没落库**的会话：它们在整理期间才会写出第一行，清表会把它算漏。
        const pending = this.pendingSessions();
        if (pending.length > 0) {
          throw new SessionStoreError(
            "SESSION_ORGANIZE_LIVE",
            "session-rdb: organize refused; " +
              String(pending.length) +
              " session(s) have events that were never flushed: " +
              pending.join(", "),
          );
        }
        // 最后一个取消点：破坏性动作（删孤儿行、清表重建、删附件文件）起手之前。过了这里就一路跑到底。
        throwIfCancelled(signal, "SESSION_ORGANIZE_CANCELLED", "organize was cancelled");
        // 维护门：从这一刻起，所有写入口（append / 建会话 / 覆盖导入 / fork）排队等整理结束。
        // 已在途的那几批写不受影响——它们要么已经提交，要么在下一批之前被门挡住。
        deps.maintenance.enter();
        // 这一轮的身份：作业给了就用它（页面能对上），没给就铸一个 `manual-<ts>`。
        const runId = options.jobId ?? "manual-" + String(Date.now());
        // VACUUM 默认**不跑**（真机：迁移 448 s、随后 checkpoint 91 s、VACUUM 写 4.2 GB WAL）。
        // 迁移是必须的，压缩空间是可选动作；要跑得显式 `vacuum: true`。
        const durations: Record<string, number> = {
          migrations: 0,
          sessions: 0,
          materialize: 0,
          prune: 0,
          events: 0,
          attachments: 0,
          stats: 0,
          checkpoint: 0,
          vacuum: 0,
        };
        const log = deps.logger();
        // 一步：起止各一条 info，结束那条带耗时与这一步的数字（VACUUM 是分钟级，没有它就「像卡死」）。
        type Stage =
          | "migrations"
          | "sessions"
          | "materialize"
          | "prune"
          | "events"
          | "attachments"
          | "stats"
          | "checkpoint"
          | "vacuum";
        const step = async <T>(
          name: Stage,
          label: string,
          run: () => Promise<T>,
          detail: (value: T) => string,
        ): Promise<T> => {
          log.info("整理：" + label + " 开始");
          options.onStage?.(name);
          const started = Date.now();
          const value = await run();
          durations[name] = Date.now() - started;
          log.info(
            "整理：" +
              label +
              " 完成（" +
              detail(value) +
              "，用时 " +
              String(durations[name]) +
              " ms）",
          );
          return value;
        };
        try {
          // 迁移现在全部在打开路径上跑完，这一步通常没有待办（保留离线入口：将来真有「不能挂启动」的
          // 分钟级迁移时，organize 仍要求「没有运行中会话」，是唯一允许在那时改结构的入口）。
          const applied = await step(
            "migrations",
            "迁移",
            async () =>
              await runOfflineMigrations(
                deps.backend().database,
                // 降级 / 跳过的会话在这里报出来（迁移自己不写日志：它只交回结果）。
                sessionMigrations({ warn: (message) => log.warn("session-rdb: " + message) }),
              ),
            (ids) =>
              ids.length === 0
                ? "没有待执行的迁移"
                : "执行 " + String(ids.length) + " 条：" + ids.join(", "),
          );
          if (applied.length > 0) {
            log.warn("session-rdb: offline migrations applied: " + applied.join(", "));
          }
          // 孤儿会话回收**必须排在 `prune` 之前**：它只删会话行、桥接行留着，靠同一轮的 `prune` 收掉；
          // 排到 `prune` 之后的话，这批桥接行要等下一次整理才收（用户会看到「整理完库没变小」）。
          // 排在 `materialize` 之前还顺带保证：刚被删掉会话行、但桥接行还在的那些继承行，会在同一轮被物化。
          const sessions = await step(
            "sessions",
            "孤儿会话",
            async () => await this.collectOrphanSessions(runId, options.onProgress),
            (value) =>
              "删 " +
              String(value.deleted) +
              "/" +
              String(value.candidates) +
              " 个、跳过（父未知）" +
              String(value.skippedUnknownParent) +
              " 个",
          );
          // 物化 → 收桥接行 → 回收（顺序不能换）：物化把父前缀补成子会话自己的行，收桥接行才安全；
          // 两步都排在事件孤儿回收之前，否则父的桥接行会先被当孤儿删掉（子会话的前缀就断了）。
          const materialized = await step(
            "materialize",
            "物化继承",
            async () => await this.materializeInheritance(),
            (value) => "物化 " + String(value.materialized) + "/" + String(value.total) + " 条",
          );
          const prunedBridgeRows = await step(
            "prune",
            "收桥接行",
            async () => await this.pruneBridgeRows(runId, options.onProgress),
            (value) => "收掉 " + String(value) + " 行",
          );
          // 事件孤儿与附件回收**分成两步**：`events` 必须在 `prune` 之后（桥接行收完，事件行才成孤儿），
          // `attachments` 在它之后。绑成一步时日志只有一行合计，看不出「subagent 删了 → 桥接行被 prune →
          // 它的事件行才成孤儿」这条因果。
          const orphanEvents = await step(
            "events",
            "孤儿事件",
            async () => await this.collectOrphanEvents(runId, options.onProgress),
            (value) => String(value) + " 条",
          );
          // 附件回收：**回填完成前是空操作**（索引没建时「没有引用」不等于「没人用」，见 `collectOrphanAttachments`）。
          const orphanAttachments = await step(
            "attachments",
            "孤儿附件",
            async () => await this.collectOrphanAttachments(),
            (value) => String(value) + " 个",
          );
          const rebuiltSessions = await step(
            "stats",
            "统计重建",
            async () => await this.rebuildStats(runId, options.onProgress),
            (value) => String(value) + " 个会话",
          );
          // WAL 只在要 VACUUM 时先收（真机：checkpoint 91 s，单独计时才看得出它值不值）。
          if (options.vacuum === true) {
            await step(
              "checkpoint",
              "WAL checkpoint",
              async () => await deps.backend().checkpointWal(),
              () => "WAL 已收",
            );
            await step(
              "vacuum",
              "VACUUM",
              async () => await deps.backend().vacuum(),
              () => "空间已回收",
            );
          } else {
            log.info("整理：VACUUM 跳过（默认不压缩；需要时显式 vacuum: true）");
          }
          return {
            orphanSessions: sessions.deleted,
            // 分母：这一轮的孤儿候选总数（页面显示「已删 N / 共 M」）。
            orphanSessionCandidates: sessions.candidates,
            // 拆开报两个数：因父已删而删的（含级联）与因「不知道父是谁」跳过的。
            orphanSubagentSessions: sessions.deleted,
            skippedUnknownParent: sessions.skippedUnknownParent,
            orphanEvents,
            orphanAttachments,
            rebuiltSessions,
            materializedSessions: materialized.materialized,
            prunedBridgeRows,
            softDeletedPending: await this.softDeletedPendingCount(),
            durations,
          };
        } finally {
          deps.maintenance.leave();
        }
      });
    },

    /**
     * 物化继承：对**每一条**继承行，把父前缀补成子会话自己的桥接行，然后删掉那条继承行。
     *
     * 父在不在都做（删除只删会话行，桥接行还在，所以前缀读得出来）；批次上限只影响事务次数，
     * 不影响结果——继承行删掉之后重跑是空操作（可续跑）。
     * @param batchSize - 每批物化几条继承行。
     * @returns 物化条数与总条数（日志里的「物化 i/N」）。
     */
    async materializeInheritance(batchSize = 20): Promise<{ materialized: number; total: number }> {
      await deps.ready();
      const backend = deps.backend();
      const log = deps.logger();
      // 物化会产出空前缀（静默丢数据）的唯一前提是「父的桥接行缺失」：动手之前先判一次。
      await assertPrefixComplete(backend.database, "materialize");

      const rows = sessionInheritance.table(backend.database);
      const children: string[] = [];
      for await (const row of rows.select({ child: rows.f_session_id })) children.push(row.child);
      const total = children.length;
      let materialized = 0;
      for (let index = 0; index < total; index += batchSize) {
        const batch = children.slice(index, index + batchSize);
        // 计数写在**事务之外**：今天两个执行器（sqlite / postgres）都是「回调只跑一次、失败就回滚抛出」
        // （见 `zephyr-rdb` 的 `transaction` 实现，没有重试循环），所以计数进闭包也不会重复；但计数的语义
        // 是「本批提交成功了几条」，摆在提交之后才对得上——将来若给事务加重试，这里不会翻倍。
        let done = 0;
        await backend.transaction(async (tx) => {
          for (const child of batch) {
            const changed = await materializePrefix(tx.database, child);
            if (changed) done += 1;
          }
        });
        materialized += done;
        log.info(
          "整理：物化继承 " +
            String(materialized) +
            "/" +
            String(total) +
            " 条（前缀已补成子会话自己的桥接行）",
        );
      }
      return { materialized, total };
    },

    /**
     * 收桥接行：删「没有会话行、也没有继承行引用」的那些（物化之后的清理步）。
     * @returns 删掉的行数。
     */
    // 有多少软删行在等「会话行消失」（整理不收它们，见 `softDeletedPending` 的注释）。
    async softDeletedPendingCount(): Promise<number> {
      const links = sessionEvents.table(deps.backend().database);
      let total = 0;
      for await (const row of links
        .select({ n: E.countIf(E.gt(links.f_deleted_at, 0)) })
        .where(E.gt(links.f_deleted_at, 0))) {
        total = row.n;
      }
      return total;
    },

    // 收桥接行：按会话 id 分批（每批一个事务），每批一条回执。
    async pruneBridgeRows(runId: string, onProgress?: ProgressSink): Promise<number> {
      await deps.ready();
      let total = 0;
      let after: string | undefined;
      for (;;) {
        const startedAt = Date.now();
        const batch = await deps.backend().transaction((tx) =>
          pruneBridgeRowsBatch(tx.database, {
            ...(after === undefined ? {} : { after }),
            batchSize: BRIDGE_SESSION_BATCH,
          }),
        );
        if (batch.cursor === undefined) {
          if (batch.removed === 0) break;
        }
        total += batch.removed;
        await recordOrganizeBatch(deps.backend().database, {
          runId,
          stage: "prune",
          cursor: batch.cursor,
          rows: batch.removed,
          counts: { removed: total },
          startedAt,
        });
        onProgress?.({ stage: "prune", done: total, total: total });
        await yieldToLoop();
        if (batch.cursor === undefined) break;
        after = batch.cursor;
      }
      return total;
    },

    // 事件孤儿：按 `t_events.f_id` 分批（每批一个事务），每批一条回执。
    async collectOrphanEvents(runId: string, onProgress?: ProgressSink): Promise<number> {
      await deps.ready();
      // 先判前缀完整（与整段回收同一道闸）：有缺口就 fail loud，一个事件都不删。
      await assertPrefixComplete(deps.backend().database, "collect");
      let total = 0;
      let after: number | undefined;
      for (;;) {
        const startedAt = Date.now();
        const batch = await deps.backend().transaction((tx) =>
          collectOrphansBatch(tx.database, {
            ...(after === undefined ? {} : { after }),
            batchSize: EVENT_BATCH,
          }),
        );
        total += batch.removed;
        await recordOrganizeBatch(deps.backend().database, {
          runId,
          stage: "events",
          cursor: batch.cursor === undefined ? undefined : String(batch.cursor),
          rows: batch.removed,
          counts: { removed: total },
          startedAt,
        });
        onProgress?.({ stage: "events", done: total, total: total });
        await yieldToLoop();
        if (batch.cursor === undefined) break;
        after = batch.cursor;
      }
      // 事件行没了，指向它们的附件引用也一起清（索引不跟着走就永久拦住回收）。
      return total;
    },

    // 统计重建：按会话 id 分批（每批一个事务，逐个「删旧行 + 重算」），每批一条回执。
    async rebuildStats(runId: string, onProgress?: ProgressSink): Promise<number> {
      await deps.ready();
      const database = deps.backend().database;
      let rebuilt = 0;
      // `t_event_usage`（每条事件一行）按 `t_events.f_id` 分批回填，每批一条回执并让出事件循环；
      // 两张**会话**汇总表交给下面的按会话分批（这里传 `sessions: false`，否则同一件事做两次）。
      await deps.backend().rebuildAllStats({
        sessions: false,
        onBatch: async (batch) => {
          await recordOrganizeBatch(database, {
            runId,
            stage: "stats",
            cursor: batch.cursor,
            rows: batch.rows,
            counts: { rebuilt },
            startedAt: Date.now(),
          });
          onProgress?.({ stage: "stats", done: rebuilt, total: rebuilt });
          await yieldToLoop();
        },
      });
      let after: string | undefined;
      for (;;) {
        const startedAt = Date.now();
        const batch = await deps.backend().transaction((tx) =>
          rebuildStatsBatch(tx.database, {
            ...(after === undefined ? {} : { after }),
            batchSize: STATS_SESSION_BATCH,
          }),
        );
        rebuilt += batch.rebuilt;
        await recordOrganizeBatch(database, {
          runId,
          stage: "stats",
          cursor: batch.cursor,
          rows: batch.rebuilt,
          counts: { rebuilt },
          startedAt,
        });
        onProgress?.({ stage: "stats", done: rebuilt, total: rebuilt });
        await yieldToLoop();
        if (batch.cursor === undefined) break;
        after = batch.cursor;
      }
      await dropOrphanStats(database);
      return rebuilt;
    },
    async vacuumDatabase(
      options: {
        readonly onStage?: (stage: "checkpoint" | "vacuum") => void;
      } = {},
    ): Promise<{ reclaimedBytes: number; durations: Record<string, number> }> {
      await deps.ready();
      const backend = deps.backend();
      const log = deps.logger();
      const before = await backend.reclaimable();
      const durations: Record<string, number> = { checkpoint: 0, vacuum: 0 };

      log.info("压缩：WAL checkpoint 开始");
      options.onStage?.("checkpoint");
      let started = Date.now();
      await backend.checkpointWal();
      durations["checkpoint"] = Date.now() - started;
      log.info("压缩：WAL checkpoint 完成（用时 " + String(durations["checkpoint"]) + " ms）");

      log.info("压缩：VACUUM 开始");
      options.onStage?.("vacuum");
      started = Date.now();
      await backend.vacuum();
      durations["vacuum"] = Date.now() - started;
      log.info("压缩：VACUUM 完成（用时 " + String(durations["vacuum"]) + " ms）");

      // VACUUM 会写出一份等量级的 WAL（真机 4.2 GB）：不收掉的话下次启动要先恢复它。
      log.info("压缩：收尾 checkpoint 开始");
      options.onStage?.("checkpoint");
      started = Date.now();
      await backend.checkpointWal();
      durations["checkpoint"] = (durations["checkpoint"] ?? 0) + (Date.now() - started);
      log.info("压缩：收尾 checkpoint 完成（累计 " + String(durations["checkpoint"]) + " ms）");

      const after = await backend.reclaimable();
      const reclaimedBytes =
        before === undefined || after === undefined
          ? 0
          : Math.max(0, before.reclaimableBytes - after.reclaimableBytes);
      log.info("压缩：完成（回收 " + String(reclaimedBytes) + " 字节）");
      return { reclaimedBytes, durations };
    },

    /**
     * 回收附件对象：磁盘上有、索引里没有任何引用、且过了保留期。
     *
     * **回填完成前是空操作**：索引还没建立时，「没有任何引用」不等于「没人用」，照差集删就是删掉
     * 正在被引用的图片。判据是迁移账本里有 `20261212-attachment-refs-backfill`（回填那一条）。
     * @returns 删掉的对象数（没删就是 0）。
     */
    async collectOrphanAttachments(): Promise<number> {
      await deps.ready();
      const backend = deps.backend();
      if (!(await backfilled(backend.database))) return 0;
      const referenced = await referencedAttachmentIds(backend.database);
      const report = await collectOrphanAttachmentsOnDisk({
        root: deps.attachmentsRoot(),
        referenced,
        retentionMs: deps.attachmentRetentionMs(),
        now: Date.now(),
      });
      return report.objects + report.aliases;
    },

    // 「还在途」的判据只剩 pending：建了会话但事件还没落库（这种会话在整理期间才写出第一行）。
    // 写句柄不再算——闲置句柄由维护门挡住，不构成「并发写」。
    pendingSessions(): string[] {
      return [...deps.tracker.pendingEntries()].map(([id]) => String(id));
    },

    // 孤儿 subagent 会话（`origin=subagent` 且父会话已不存在）的回收：判据里**不看归档**，也**不看写句柄**。
    //
    // 为什么句柄不算：组织里的那条口径是「停写靠维护门，句柄不算」——`organize` 进门时已经拒绝过 pending、
    // 门挡住之后到达的写，所以闲置句柄既不构成并发写、也不该保护任何一行。孤儿 subagent 会话尤其没有
    // 「用户切回来」这回事：父已经不存在、它自己也不在列表里（`includeSubagents` 默认 false），留着只是
    // 一堆没人会再打开的行。按句柄跳过它，用户看到的就是「整理没清干净」。
    //
    // 为什么保留 pending：pending 是「内存里有还没落库的事件」，删会话行会连它一起丢——`organize` 在进门
    // 前已经拒绝过这种状态，这里再判一次是为了独立调用（`collectOrphanSessions` 也对外）。
    // 返回值分两类数：这轮删掉多少（`deleted`，含级联）与因「不知道父是谁」跳过多少（`skippedUnknownParent`）。
    // **分批**（每批一个事务、每批一条回执）：候选一次算完（含级联闭包），再按 `f_session_id` 分批删。
    //
    // 为什么候选必须一次算完：级联靠「父自己也在这批里」推进，边删边算会退化——删掉 A(subagent) 之后，
    // A 的子要等 `prune` 收掉 A 的桥接行才成孤儿，同一轮就删不到它。
    // 为什么可以分批（而不是原子）：孤儿判据**完全基于库状态**，不依赖「上一轮删了什么」——断了之后没删的
    // 仍是孤儿，下次整理接着删，收敛且幂等。「删了一半」不是错误状态，只是进度停在一半。
    // 游标只用于**回执与进度**（`f_session_id` 排序稳定）：重跑时候选会重新算，已删的自然不在。
    async collectOrphanSessions(
      runId: string,
      onProgress?: ProgressSink,
    ): Promise<{
      readonly deleted: number;
      readonly candidates: number;
      readonly skippedUnknownParent: number;
    }> {
      await deps.ready();
      const orphans = await deps.backend().listOrphanSubagentSessions();
      // pending 的跳过（内存里有还没落库的事件）：整理在进门前已经拒绝过这种状态，这里再判一次是为了独立调用。
      const deletable = orphans.ids
        .filter((id) => !deps.tracker.hasPending(id))
        .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
      const skippedUnknownParent = orphans.skippedUnknownParent;
      const candidates = deletable.length;
      if (candidates === 0) return { deleted: 0, candidates, skippedUnknownParent };
      let deleted = 0;
      for (let at = 0; at < deletable.length; at += SESSION_BATCH) {
        const batch = deletable.slice(at, at + SESSION_BATCH);
        const startedAt = Date.now();
        const counts = { deleted, candidates };
        void counts;
        try {
          const result = await deps.backend().transaction((tx) => tx.deleteSessions(batch));
          for (const id of batch) deps.forgetLive(id);
          for (const id of batch) deps.notifyFlushed(id);
          deleted += result.deleted;
          // 派生行跟着会话走（统计行 + 用量引用标记）：失败只 warn（可重建），不打断整理。
          const repair = await repairDerivations([
            ...batch.map((id) => ({
              step: "session-stats" as const,
              run: () => deps.backend().deleteSessionStats(id),
            })),
            {
              step: "usage-flags",
              run: () => deps.backend().refreshEventUsageFlags(result.eventIds),
            },
          ]);
          for (const failure of repair.failures) {
            deps
              .logger()
              .warn(
                "session-rdb: orphan session recovered but a derivation is stale (" +
                  failure.step +
                  "): " +
                  failure.message,
              );
          }
          await recordOrganizeBatch(deps.backend().database, {
            runId,
            stage: "sessions",
            cursor: batch[batch.length - 1],
            rows: batch.length,
            counts: { deleted, candidates },
            startedAt,
          });
          onProgress?.({ stage: "sessions", done: deleted, total: candidates });
          await yieldToLoop();
        } catch (error: unknown) {
          // 这一批没做完：写一条「没跑完」的回执（进度与错误都留档），再把错误往上抛。
          await recordOrganizeStop(
            deps.backend().database,
            {
              runId,
              stage: "sessions",
              cursor: batch[0],
              rows: 0,
              counts: { deleted, candidates },
              startedAt,
            },
            error instanceof Error ? error.message : String(error),
          );
          throw error;
        }
      }
      return { deleted, candidates, skippedUnknownParent };
    },
    async vacuum(): Promise<void> {
      await deps.ready();
      await deps.backend().vacuum();
    },

    async archivedSessionIds(): Promise<ReadonlySet<string>> {
      await deps.ready();
      const state = await deps.backend().storage.readDomainGlobal("workspace");
      // global 文档是写进去的 JSON：字段在不在只能 `in` 收窄后再看是不是数组。
      const archived =
        typeof state === "object" && state !== null && "archivedSessionIds" in state
          ? state.archivedSessionIds
          : undefined;
      return new Set((Array.isArray(archived) ? archived : []).map(String));
    },

    async stopAgent(id: SessionId): Promise<void> {
      await deps.stopAgent(id);
    },
  };
}
