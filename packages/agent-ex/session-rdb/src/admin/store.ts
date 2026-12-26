// 门面：会话落盘的管理面入口（查询以外的导入导出、运维、分支端口）与数据面核心的组装。
//
// 上游契约的口径是 handle 模型（create / open / flush / stat / list）；分支与管理面要的是行级读写，
// 所以同一个实例再实现一份 SessionRdbStore 的能力面（asRdbStore 探测）。数据面在 data/store/persistence-core.ts。
//
// 可选能力一律用**契约令牌** `inject.optional` 取（归档面 / 分支面），不按字符串名字取：
// 名字是一层可以被拼错的间接引用，令牌有类型面、也参与装配排序（zephyr 的 `optional` 语义：
// 「可能没有提供者」，不是「可以不按依赖序」）。代价是**提供者必须排在会话行之前**——手动
// `ctx.plugin(...)` 晚挂载的宿主拿不到它，各调用点都有退化路径（见 archivedSessionIds）。
//
// **本行不认识 workspace 域**：跨域动作（挂工作区、认目录）不在持久化行上——那是编排职责，住在
// `@morlay/dsh-workspace`（见 `SessionWorkspace` 端口）。本行只留本域能力：读写日志、建会话、派生原语。
//
// **装配期错误的约定**（本文件与 query.ts 一致）：清单里缺本包依赖的服务是装配错误，抛裸 `Error` 并以
// `session-rdb: ` 开头（它不是域失败，不该占一个 wire 域码）；只有运行期失败才带 `SessionStoreError` 的域码。
import { join } from "node:path";
import { SessionId, SessionLogOffset } from "@morlay/dsh-session/contract";
import { inject, Injectable, type Context, type OnInit, type OnDispose } from "@morlay/zephyr";
import { SessionAgentControl } from "@morlay/session-rdb/contract";
import { SessionStoreError } from "../data/errors.ts";
import type {
  SessionBulkDeleteItem,
  SessionBulkDeleteResult,
  SessionEventLocatorQuery,
  SessionExportBatchResult,
  SessionExportItem,
  SessionImportBatchResult,
  SessionRdbStore,
  SessionRowsPage,
  SessionRowsQuery,
  SessionUsageAggregate,
} from "@morlay/session-rdb/contract";
import type {
  SessionLocateValue,
  SessionRepairAction,
  SessionRepairValue,
} from "@morlay/session-rdb/endpoint";
import { replaceLiveSessionLog, SessionDerivedStateRdb } from "../data/store/derived-state.ts";
import { RdbPersistenceCore } from "../data/store/persistence-core.ts";
import { checkConsistency, type ConsistencyReport } from "./consistency.ts";
import { locateSessionEvents } from "./locate.ts";
import { createRepair } from "./repair.ts";
import { createMaintenance } from "./maintenance.ts";
import { createImporter } from "./import-export/index.ts";
import { DEFAULT_CONFIG, type RdbConfig } from "../data/store/persistence-core.ts";
import { isTracer, Tracer, type Span } from "@morlay/zephyr-log";
import { failureCodeOf } from "../data/errors.ts";
import { listSessionRows } from "./stats/index.ts";
import { libraryStatusOf } from "../data/store/migration-state.ts";
import type { OrganizeProgress } from "./maintenance.ts";
import { sessionMigrations } from "../data/store/migrations.ts";
import type {
  RewindOutcome,
  SessionLibraryStatusValue,
  SessionVacuumResult,
} from "@morlay/session-rdb/contract";

export type { RdbConfig };

/** 没装跨度面时的空 span：埋点不因缺日志而崩。 */
const NOOP_SPAN: Span = {
  recording: false,
  setAttribute(): void {},
  setError(): void {},
};

@Injectable()
export class SessionPersistenceRdb
  extends RdbPersistenceCore
  implements SessionRdbStore, OnInit, OnDispose
{
  static readonly Config = (input: RdbConfig = DEFAULT_CONFIG): RdbConfig => input;

  private readonly agents = inject.optional(SessionAgentControl);

  // 派生状态的失效钩子住在数据层的行上（`data/store/derived-state.ts`）：本行不认识它，只在导入换掉整段
  // 日志之后按需调一次。可选注入——没有这一行时钩子缺席，导入照常进行（退化路径）。
  private readonly derivedStateRow = inject.optional(SessionDerivedStateRdb);

  /** 跨度面（装配给了就用；构造期是占位符，见 `isTracer`）。 */
  private readonly tracerProvided = inject.optional(Tracer);

  // 管理面端口：门面把这些入口交给运维动作 / 导入（它们不认识本类）。
  private readonly ops = createMaintenance({
    ready: () => this.opened,
    backend: () => this.backendOf(),
    tracker: this.tracker,
    sessions: () => this.sessions,
    forgetLive: (id) => this.liveRouting?.forget(id),
    notifyFlushed: (id) => this.notifyFlushed(id),
    drainLiveWrites: () => this.drainLiveWrites(),
    maintenance: this.maintenanceGate,
    stopAgent: (id) => this.stopAgent(id),
    logger: () => this.logger,
    span: (name, run) => this.withSpan(name, run),
    attachmentsRoot: () => join(this.appEnv.values.dataDir, "attachments", "v1"),
    attachmentRetentionMs: () => this.attachmentsRetentionMs,
  });

  /**
   * 给一段运维动作开 span；装配没装跨度面时用空 span 直通（业务照跑）。
   * @param name - span 名。
   * @param run - 这段动作。
   * @returns `run` 的结果。
   */
  private withSpan<T>(name: string, run: (span: Span) => Promise<T>): Promise<T> {
    const tracer = isTracer(this.tracerProvided) ? this.tracerProvided : undefined;
    return tracer === undefined ? run(NOOP_SPAN) : tracer.withSpan(name, run);
  }

  private readonly repair = createRepair({
    ready: () => this.opened,
    backend: () => this.backendOf(),
    replaceLog: (id, meta, inheritedEventCount, events) =>
      this.writePath().replaceSessionLog(
        SessionId(id),
        meta,
        SessionLogOffset(inheritedEventCount),
        [...events],
      ),
    isLive: (id) =>
      this.tracker.hasOpenHandle(SessionId(id)) || this.tracker.hasPending(SessionId(id)),
    deleteSession: (id) => this.ops.deleteSessionWithRepair(id),
  });

  private readonly importer = createImporter({
    ready: () => this.opened,
    create: (header, inherited) =>
      this.create(header, { inheritedEventCount: SessionLogOffset(inherited) }),
    hasOpenHandle: (id) => this.tracker.hasOpenHandle(id),
    replace: (id, header, inheritedEventCount, events) =>
      this.writePath().replaceSessionLog(id, header, SessionLogOffset(inheritedEventCount), [
        ...events,
      ]),
    liveSession: (id) => this.sessions.get(id),
    replaceLiveLog: (live, events) => replaceLiveSessionLog(live, events),
    resetLiveDerivedState: (session) => this.resetLiveDerivedState(session),
    stopLoop: (id) => this.stopAgent(id),
  });

  async onInit(_ctx: Context): Promise<void> {
    this.config = this.rowConfig;
    this.startPaths();
    this.installLiveRouting();
    // 截断之后的两处收口都挂在门面上（数据面不认识投影水位、也不认识 agent）：
    // ① 派生水位（投影 cell / token-meter）；② 活 agent 的 turn 游标——不复位它，重放那一轮会接着
    // 被截掉的那一轮往下数（turn 跳号），上游按 turn 折叠的投影找不到它，界面就是「发出了但一直排队」。
    this.onLiveTruncated = (session) => this.derivedStateRow?.resetLiveDerivedState(session);
    this.onLiveTurnReset = (id, turn) => this.agents?.resetTurnCursor(String(id), turn);
  }

  async onDispose(): Promise<void> {
    await this.liveRouting?.shutdown();
    // 卸载时把合并窗里那批 `session-persistence/flush` 立即发出去（同上游基类的 teardown effect）。
    this.drainFlushed();
  }

  async listRows(query: SessionRowsQuery = {}): Promise<SessionRowsPage> {
    await this.opened;
    const backend = this.backendOf();
    return await listSessionRows(backend.database, backend.storage, query);
  }

  // —— 运维动作转发（实现见 ./maintenance.ts）——

  deleteSession(id: string, signal?: AbortSignal): Promise<void> {
    return this.ops.deleteSession(id, signal);
  }

  deleteSessionWithRepair(id: string, signal?: AbortSignal) {
    return this.ops.deleteSessionWithRepair(id, signal);
  }

  // 事件定位：条件进 SQL，只回命中片段与窗口；坏会话照样能定位（它不解析整段日志）。
  async locateEvents(
    sessionId: string,
    query: SessionEventLocatorQuery = {},
  ): Promise<SessionLocateValue> {
    await this.opened;
    const backend = this.backendOf();
    return await locateSessionEvents(
      backend.database,
      sessionId,
      await backend.reads.getSession(sessionId),
      query,
    );
  }

  repairSession(sessionId: string, action: SessionRepairAction): Promise<SessionRepairValue> {
    return this.repair.repairSession(sessionId, action);
  }

  // 批量删除：逐条复用单条的守卫（已归档、非运行中），整批不回滚；每条的重算在该条的删除里完成。
  async bulkDelete(ids: readonly string[]): Promise<SessionBulkDeleteResult> {
    await this.opened;
    const items: SessionBulkDeleteItem[] = [];
    for (const id of ids) {
      try {
        await this.ops.deleteSessionWithRepair(id);
        items.push({ sessionId: id, ok: true });
      } catch (error) {
        items.push({ sessionId: id, ok: false, code: failureCodeOf(error) });
      }
    }
    return { items };
  }

  async libraryStatus(): Promise<SessionLibraryStatusValue> {
    await this.opened;
    const backend = this.backendOf();
    return await libraryStatusOf(
      backend.database,
      sessionMigrations(),
      await backend.reclaimable(),
    );
  }

  vacuumDatabase(options?: {
    readonly onStage?: (stage: "checkpoint" | "vacuum") => void;
  }): Promise<SessionVacuumResult> {
    return this.ops.vacuumDatabase(options);
  }

  organize(
    signal?: AbortSignal,
    options?: {
      readonly vacuum?: boolean;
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
      readonly onProgress?: (progress: OrganizeProgress) => void;
      readonly jobId?: string;
    },
  ) {
    return this.ops.organize(signal, options);
  }

  // 就地截断：**先停这个会话的 agent，再截**（不是「有人在跑就拒」）。
  //
  // 停不干净（取消失败 / 迟迟不 idle）或停完还有在途写，才拒——那条错误码的语义因此是
  // 「没能停干净、稍后再试」，不是「先去停」。
  async rewindSession(
    id: string,
    atSeq: number,
    options: { readonly restore?: boolean } = {},
  ): Promise<RewindOutcome> {
    const sessionId = SessionId(id);
    try {
      await this.stopAgent(sessionId);
    } catch (error: unknown) {
      throw new SessionStoreError(
        "SESSION_REWIND_LIVE",
        "session " +
          id +
          " could not be stopped cleanly; retry later (" +
          (error instanceof Error ? error.message : String(error)) +
          ")",
      );
    }
    if (this.tracker.hasPending(sessionId)) {
      throw new SessionStoreError(
        "SESSION_REWIND_LIVE",
        "session " + id + " still has in-flight writes after stopping; retry later",
      );
    }
    return await this.writePath().rewind(sessionId, atSeq, options);
  }

  collectOrphanSessions(runId = "manual-" + String(Date.now())) {
    return this.ops.collectOrphanSessions(runId);
  }

  vacuum(): Promise<void> {
    return this.ops.vacuum();
  }

  archivedSessionIds(): Promise<ReadonlySet<string>> {
    return this.ops.archivedSessionIds();
  }

  // 导入 / 覆盖导入（实现见 ./import-export/）；`signal` 的取消点在停写与提交之前。
  importZip(zip: Uint8Array, targetId?: string, signal?: AbortSignal): Promise<string> {
    return this.importer.importZip(zip, targetId, signal);
  }

  // 批量导入：逐条结算，坏包不影响其它包（取消在逐条之间查）。
  importMany(zips: readonly Uint8Array[], signal?: AbortSignal): Promise<SessionImportBatchResult> {
    return this.importer.importMany(zips, signal);
  }

  // 批量导出：逐条复用单条导出（同一份上游 format），一条失败不影响其它条。
  async exportMany(ids: readonly string[]): Promise<SessionExportBatchResult> {
    await this.opened;
    const items: SessionExportItem[] = [];
    for (const id of ids) {
      try {
        const raw = await this.readRaw(id);
        if (raw === undefined) {
          items.push({ sessionId: id, ok: false, code: "SESSION_NOT_FOUND" });
          continue;
        }
        items.push({ sessionId: id, ok: true, filename: raw.filename, content: raw.content });
      } catch (error: unknown) {
        const code = failureCodeOf(error);
        items.push({ sessionId: id, ok: false, ...(code === undefined ? {} : { code }) });
      }
    }
    return { items };
  }

  async checkConsistency(): Promise<ConsistencyReport> {
    await this.opened;
    return await checkConsistency(this.backendOf().database);
  }

  async usageReport(sinceMs?: number): Promise<SessionUsageAggregate> {
    await this.opened;
    return await this.backendOf().usageReport(sinceMs);
  }

  // 覆盖导入等整段替换内存 log 的路径复用 rewind 的失效钩子；钩子的实现在分支行（它读投影与 token-meter）。
  resetLiveDerivedState(session: unknown): void {
    this.derivedStateRow?.resetLiveDerivedState(session);
  }

  private async stopAgent(id: SessionId): Promise<void> {
    const agent = this.agents?.get(id);
    if (agent === undefined) return;
    agent.cancel?.({ kind: "user" }, { keepInbox: true });
    await agent.whenIdle();
  }
}
