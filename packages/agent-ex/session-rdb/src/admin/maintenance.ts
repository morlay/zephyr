// 管理面的运维动作：删除会话（含派生状态重算）、整理（孤儿回收 + 统计重建 + VACUUM）、归档集合。
//
// 判据：删除与整理都先排水、再判有没有运行中的写者，拒绝比猜安全（派生表可销毁重建）。
import { SessionId as toSessionId, type SessionId } from "@morlay/dsh-session/contract";
import type { Sessions } from "@morlay/dsh-session/contract";
import type { Span } from "@morlay/zephyr-log";
import type { Backend } from "../data/backend.ts";
import type { RdbBackendTracker } from "../data/store/handles.ts";
import { SessionStoreError, throwIfCancelled } from "../data/errors.ts";
import type { MaintenanceGate } from "../data/store/maintenance-gate.ts";
import { repairDerivations, type DerivationRepairReport } from "./consistency.ts";
import { runOfflineMigrations } from "@morlay/zephyr-rdb";
import { sessionMigrations } from "../data/store/migrations.ts";

/** 运维动作要的端口：只碰后端、句柄账本与归档面。 */
export interface MaintenanceDeps {
  ready(): Promise<void>;
  backend(): Backend;
  readonly tracker: RdbBackendTracker;
  sessions(): Sessions;
  /** live 路由的记账回收（会话删除 / 孤儿回收时）。 */
  forgetLive(id: SessionId): void;
  drainLiveWrites(): Promise<unknown[]>;
  /** 维护门：整理期间挡住写（见 `data/store/maintenance-gate.ts`）。 */
  maintenance: MaintenanceGate;
  stopAgent(id: SessionId): Promise<void>;
  logger(): { warn(message: string): void };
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
      if (row.fArchivedAt === null) {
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
      const repair = await this.repairDeletedSession(sessionId, referenced);
      return { sessionId: String(sessionId), repair };
    },

    // 删除之后的两步重算：失败进 report（不吞掉，也不打断删除）。
    async repairDeletedSession(
      sessionId: SessionId,
      eventIds: readonly string[],
    ): Promise<DerivationRepairReport> {
      const repair = await repairDerivations([
        {
          step: "session-stats",
          run: () => deps.backend().deleteSessionStats(sessionId),
        },
        {
          step: "usage-flags",
          run: () => deps.backend().refreshEventUsageFlags(eventIds),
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
     * 整理数据：孤儿回收 → 统计重建 → VACUUM。
     *
     * **取消只在起手之前生效**：这三步不是可分段提交的（统计重建是清表再全量回填），跑到一半停下会留下
     * 一张半成品派生表——它可重建，但没人说得清「哪些会话已重算、哪些没动」。所以取消点全在破坏性动作
     * 之前，取消即「一行没动」，没有中途取消。
     * @param signal - 取消信号（`sessionAdmin/cancel` 置位）。
     * @returns 整理的计数。
     */
    async organize(signal?: AbortSignal): Promise<{
      orphanSessions: number;
      orphanEvents: number;
      rebuiltSessions: number;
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
        // 最后一个取消点：破坏性动作（删孤儿行、清表重建）起手之前。过了这里就一路跑到底。
        throwIfCancelled(signal, "SESSION_ORGANIZE_CANCELLED", "organize was cancelled");
        // 维护门：从这一刻起，所有写入口（append / 建会话 / 覆盖导入 / fork）排队等整理结束。
        // 已在途的那几批写不受影响——它们要么已经提交，要么在下一批之前被门挡住。
        deps.maintenance.enter();
        try {
          // 离线迁移（分钟级结构重建，例如历史库去外键）：organize 是唯一允许在「没有运行中会话」时改结构的入口，
          // 所以放在这里跑——打开库时只报「有待办」，不会在启动路径上重建百万行表。
          const applied = await runOfflineMigrations(
            deps.backend().database,
            sessionMigrations(),
          );
          if (applied.length > 0) {
            deps.logger().warn("session-rdb: offline migrations applied: " + applied.join(", "));
          }
          const orphanSessions = await this.collectOrphanSessions();
          const orphanEvents = await deps.backend().collectOrphans();
          const rebuiltSessions = await deps.backend().rebuildAllStats();
          await deps.backend().vacuum();
          return { orphanSessions, orphanEvents, rebuiltSessions };
        } finally {
          deps.maintenance.leave();
        }
      });
    },

    // 「还在途」的判据只剩 pending：建了会话但事件还没落库（这种会话在整理期间才写出第一行）。
    // 写句柄不再算——闲置句柄由维护门挡住，不构成「并发写」。
    pendingSessions(): string[] {
      return [...deps.tracker.pendingEntries()].map(([id]) => String(id));
    },

    async collectOrphanSessions(): Promise<number> {
      await deps.ready();
      const orphans = await deps.backend().listOrphanSubagentSessions();
      const deletable = orphans.filter(
        (id) => !deps.tracker.hasPending(id) && !deps.tracker.hasOpenHandle(id),
      );
      if (deletable.length === 0) return 0;
      const { deleted, eventIds } = await deps
        .backend()
        .transaction((tx) => tx.deleteSessions(deletable));
      for (const id of deletable) {
        deps.forgetLive(id);
      }
      const repair = await repairDerivations([
        ...deletable.map((id) => ({
          step: "session-stats" as const,
          run: () => deps.backend().deleteSessionStats(id),
        })),
        {
          step: "usage-flags",
          run: () => deps.backend().refreshEventUsageFlags(eventIds),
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
      return deleted;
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
