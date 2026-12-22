import { E, count, fragment, type Database } from "@morlay/zephyr-rdb";
import type {
  Backend,
  BackendTx,
  DatabaseReclaimable,
  EventInsert,
  SegmentRow,
  SessionRow,
} from "./backend.ts";
import { SessionId } from "@morlay/dsh-session/contract";
import type { UsageAggregate } from "./usage.ts";
import { eventUsage, events, sessionEvents, sessionSegments, sessions } from "./entities/index.ts";
import type { EventUsageRow } from "./store/log/usage-row.ts";
import { sessionHeaderColumns, sessionInsertColumns } from "./store/log/rows.ts";
import { titleOfEventData } from "./store/log/export.ts";
import {
  collectOrphans,
  readHead,
  readLatestTitleEvent,
  readPrevBridge,
  readSeedLength,
} from "./store/session-ops.ts";
import { headerChangedCondition, lastEventAtExpr, type ReadModel } from "./store/read-model.ts";
import type { StorageRepository } from "@morlay/session-rdb/contract";
import { usageReport } from "./store/stats-report.ts";
import type { BackfillBatch } from "./store/stats-backfill.ts";
import {
  deleteSessionStats,
  rebuildAllStats,
  rebuildSessionStats,
  refreshEventUsageFlags,
} from "./store/stats-rebuild.ts";
import { pruneWorkspaceDocuments } from "./store/workspace-documents.ts";
import { deleteTurns, truncateTurns } from "./store/session-turns.ts";
import { assertPrefixComplete, inheritedChildrenOf } from "./store/prefix-completeness.ts";
import { SessionStoreError } from "./errors.ts";
import { deleteAttachmentRefsFrom, pruneDanglingAttachmentRefs } from "./store/attachments.ts";

const INSERT_BATCH_ROWS = 1000;

/**
 * 唯一的 backend 实现：读写方法收敛在这里（读模型 + `session-ops` + 表句柄）；打开流程在 `db/open.ts`，
 * 统计面在 `db/stats.ts`。方言差异全部由 rdbkit 的表达式承担，这里不出现任何 SQL 文本。
 */
export class RdbBackend implements Backend {
  readonly storage: StorageRepository;
  readonly storeIdentity: string;

  readonly database: Database;
  readonly reads: ReadModel;

  constructor(options: {
    kind: "sqlite" | "postgres";
    database: Database;
    storage: StorageRepository;
    readModel: ReadModel;
    storeIdentity: string;
  }) {
    this.kind = options.kind;
    this.database = options.database;
    this.storage = options.storage;
    this.reads = options.readModel;
    this.storeIdentity = options.storeIdentity;
  }

  readonly kind: "sqlite" | "postgres";

  async open(): Promise<void> {
    // 打开在 `openRdbBackend` 里完成（构造后即可用）。
  }

  async close(): Promise<void> {
    await this.database.close();
  }

  async transaction<T>(fn: (tx: BackendTx) => Promise<T>): Promise<T> {
    return await this.database.transaction(async (scoped) => fn(this.#txFor(scoped)));
  }

  async listOrphanSubagentSessions() {
    const found = await this.reads.listOrphanSubagentSessions();
    return {
      ids: found.ids.map((id) => SessionId(id)),
      skippedUnknownParent: found.skippedUnknownParent,
    };
  }

  /** 当前 head 指针（分支 / 测试读路径用；写路径在 `BackendTx` 里）。 */
  async getHead(id: SessionId): Promise<Pick<SessionRow, "fHeadEventId" | "fHeadSequence">> {
    return await readHead(this.database, id);
  }

  async collectOrphans(): Promise<number> {
    // 回收是「删事件行 + 删跟着走的用量行」两步：不在一个事务里时中途失败会留下没有事件行的用量，
    // 统计里就多出一批永远算不进去的行。
    return await this.database.transaction(async (scoped) => {
      // 先判「有没有悬空继承」：有就 fail loud，一个事件都不删（判据见 `data/store/orphans.ts`）。
      await assertPrefixComplete(scoped, "collect");
      const removed = await collectOrphans(scoped);
      // 孤儿事件行没了，指向它们的附件引用也一起清（索引不跟着走就会永久拦住回收）。
      await pruneDanglingAttachmentRefs(scoped);
      return removed;
    });
  }

  async usageReport(sinceMs?: number): Promise<UsageAggregate> {
    return await usageReport(this.database, sinceMs);
  }

  async deleteSessionStats(id: string): Promise<void> {
    await deleteSessionStats(this.database, id);
  }

  async rebuildSessionStats(id: string): Promise<void> {
    await rebuildSessionStats(this.database, id);
  }

  async rebuildAllStats(
    options: {
      readonly batchSize?: number;
      readonly onBatch?: (batch: BackfillBatch) => Promise<void>;
      readonly sessions?: boolean;
    } = {},
  ): Promise<number> {
    return await rebuildAllStats(this.database, options);
  }

  async refreshEventUsageFlags(eventIds: readonly string[]): Promise<void> {
    await refreshEventUsageFlags(this.database, eventIds);
  }

  async vacuum(): Promise<void> {
    await this.database.vacuum();
  }

  async reclaimable(): Promise<DatabaseReclaimable | undefined> {
    if (this.kind !== "sqlite") return undefined;
    // 三个页计数走 `Database.sqlitePragma`：业务侧不该自己拼 `PRAGMA`（框架层的那个口子就为这件事在）。
    const pragmaOf = async (name: "freelist_count" | "page_count" | "page_size") =>
      Number((await this.database.sqlitePragma(name)) ?? 0);
    const [freelistCount, pageCount, pageSize] = await Promise.all([
      pragmaOf("freelist_count"),
      pragmaOf("page_count"),
      pragmaOf("page_size"),
    ]);
    return { pageCount, pageSize, freelistCount, reclaimableBytes: freelistCount * pageSize };
  }

  async checkpointWal(): Promise<void> {
    // PostgreSQL 没有 WAL checkpoint 这一层（vacuum 自己管），只有 SQLite 需要先收 WAL。
    if (this.kind !== "sqlite") return;
    // `PRAGMA wal_checkpoint(TRUNCATE)` 是语句而不是「pragma = 值」，所以走一次 raw 执行。
    await this.database.run(fragment("PRAGMA wal_checkpoint(TRUNCATE)"));
  }

  #txFor(rdb: Database): BackendTx {
    return {
      database: rdb,
      upsertSession: (storage, incarnation) => this.#upsertSession(rdb, storage, incarnation),
      getHead: (id) => readHead(rdb, id),
      getSeedLength: (id) => readSeedLength(rdb, id),
      updateSeedLength: (id, seedLength) => this.#updateSeedLength(rdb, id, seedLength),
      refreshTitle: (id) => this.#refreshTitle(rdb, id),
      insertEvents: (eventRows, usageRows) => this.#insertEvents(rdb, eventRows, usageRows),
      insertBridges: (rows) => this.#insertBridges(rdb, rows),
      updateHead: (id, headEventId, headSequence) =>
        this.#updateHead(rdb, id, headEventId, headSequence),
      updateHeadAndRevision: (id, headEventId, headSequence, lastEventAt) =>
        this.#updateHeadAndRevision(rdb, id, headEventId, headSequence, lastEventAt),
      bumpRevision: (id, lastEventAt) => this.#bumpRevision(rdb, id, lastEventAt),
      deleteBridgeTail: (id, fromSequence) => this.#deleteBridgeTail(rdb, id, fromSequence),
      getPrevBridge: (id, sequence) => readPrevBridge(rdb, id, sequence),
      appendSegment: (id, segment) => this.#appendSegment(rdb, id, segment),
      getLastSegment: (id) => this.#getLastSegment(rdb, id),
      deleteSession: (id) => this.#deleteSession(rdb, id),
      deleteSessions: (ids) => this.#deleteSessions(rdb, ids),
    };
  }

  async #upsertSession(
    rdb: Database,
    storage: Parameters<BackendTx["upsertSession"]>[0],
    incarnation: string,
  ): Promise<void> {
    const row = sessionInsertColumns(storage, incarnation);
    const header = sessionHeaderColumns(storage);
    const table = sessions.table(rdb);
    await table.insertIgnore(row, ["f_session_id"]);
    await table.update(
      header,
      E.and(E.eq(table.f_session_id, storage.meta.id), headerChangedCondition(header)),
    );
  }

  async #updateSeedLength(rdb: Database, id: string, seedLength: number): Promise<void> {
    const table = sessions.table(rdb);
    await table.update({ f_seed_length: seedLength }, E.eq(table.f_session_id, id));
  }

  async #refreshTitle(rdb: Database, id: string): Promise<void> {
    // 读必须走这次事务的执行面（rdb），不能用绑在基础连接上的读面：刚插入的 title 事件在
    // 事务外那条路径上读不到（PG 直接把新行挡在事务快照外），标题就一直停在旧值。
    const latest = await readLatestTitleEvent(rdb, id);
    const title = latest === undefined ? undefined : titleOfEventData(latest.fData);
    const nextTitle = title ?? null;
    // 搜索键写时归一：大小写不敏感是产品口径，归一在这里做（与回填迁移同一个 `toLowerCase`）。
    const nextLower = nextTitle === null ? null : nextTitle.toLowerCase();
    const nextSeq = title === undefined ? null : latest!.fSequence;
    const table = sessions.table(rdb);
    await table.update(
      { f_title: nextTitle, f_title_lower: nextLower, f_title_seq: nextSeq },
      E.and(
        E.eq(table.f_session_id, id),
        E.or(
          E.isDistinctFrom(table.f_title, nextTitle),
          E.isDistinctFrom(table.f_title_lower, nextLower),
          E.isDistinctFrom(table.f_title_seq, nextSeq),
        ),
      ),
    );
  }

  async #insertEvents(
    rdb: Database,
    eventRows: EventInsert[],
    usageRows: readonly EventUsageRow[],
  ): Promise<void> {
    if (eventRows.length === 0) return;
    const eventsTable = events.table(rdb);
    for (let i = 0; i < eventRows.length; i += INSERT_BATCH_ROWS) {
      await eventsTable.insertMany(
        eventRows.slice(i, i + INSERT_BATCH_ROWS).map((event) => ({
          f_event_id: event.fEventId,
          f_parent_id: event.fParentId,
          f_type: event.fType,
          f_kind: event.fKind,
          f_role: event.fRole,
          f_name: event.fName,
          f_action_id: event.fActionId,
          f_encoding: event.fEncoding,
          f_data: event.fData,
          f_created_at: event.fCreatedAt,
        })),
      );
    }
    if (usageRows.length > 0) {
      const usage = eventUsage.table(rdb);
      for (let i = 0; i < usageRows.length; i += INSERT_BATCH_ROWS) {
        await usage.insertMany(
          usageRows.slice(i, i + INSERT_BATCH_ROWS).map((row) => ({
            f_event_id: row.fEventId,
            f_created_at: row.fCreatedAt,
            f_day: row.fDay,
            f_provider: row.fProvider,
            f_model: row.fModel,
            f_referenced: row.fReferenced,
            f_subagent: row.fSubagent,
            f_input_tokens: row.fInputTokens,
            f_output_tokens: row.fOutputTokens,
            f_cache_read_tokens: row.fCacheReadTokens,
            f_reasoning_tokens: row.fReasoningTokens,
            f_total_tokens: row.fTotalTokens,
          })),
          { conflict: ["f_event_id"] },
        );
      }
    }
  }

  async #insertBridges(
    rdb: Database,
    rows: Array<{
      fSessionId: string;
      fEventId: string;
      fSequence: number;
      fSurfaceOp: string | null;
    }>,
  ): Promise<void> {
    if (rows.length === 0) return;
    const links = sessionEvents.table(rdb);
    for (let i = 0; i < rows.length; i += INSERT_BATCH_ROWS) {
      await links.insertMany(
        rows.slice(i, i + INSERT_BATCH_ROWS).map((row) => ({
          f_session_id: row.fSessionId,
          f_event_id: row.fEventId,
          f_sequence: row.fSequence,
          f_surface_op: row.fSurfaceOp,
        })),
      );
    }
  }

  async #updateHead(
    rdb: Database,
    id: string,
    headEventId: string,
    headSequence: number,
  ): Promise<void> {
    const table = sessions.table(rdb);
    await table.update(
      { f_head_event_id: headEventId, f_head_sequence: headSequence },
      E.eq(table.f_session_id, id),
    );
  }

  async #updateHeadAndRevision(
    rdb: Database,
    id: string,
    headEventId: string,
    headSequence: number,
    lastEventAt?: number,
  ): Promise<void> {
    const table = sessions.table(rdb);
    await table.update(
      {
        f_head_event_id: headEventId,
        f_head_sequence: headSequence,
        f_revision: E.add(table.f_revision, 1),
        ...(lastEventAt === undefined ? {} : { f_last_event_at: lastEventAtExpr(lastEventAt) }),
      },
      E.eq(table.f_session_id, id),
    );
  }

  async #bumpRevision(rdb: Database, id: string, lastEventAt?: number): Promise<void> {
    const table = sessions.table(rdb);
    await table.update(
      {
        f_revision: E.add(table.f_revision, 1),
        ...(lastEventAt === undefined ? {} : { f_last_event_at: lastEventAtExpr(lastEventAt) }),
      },
      E.eq(table.f_session_id, id),
    );
  }

  // 登记一段压缩：段行 + 把区间内的桥接行盖上段号（同一事务；区间内的行此时都已落库）。
  async #appendSegment(
    rdb: Database,
    id: string,
    segment: { fStartSeq: number; fEndSeq: number; fCreatedAt: number },
  ): Promise<SegmentRow> {
    const last = await this.#getLastSegment(rdb, id);
    const fSegmentId = last === undefined ? 0 : last.fSegmentId + 1;
    const row: SegmentRow = {
      fSegmentId,
      fStartSeq: segment.fStartSeq,
      fEndSeq: segment.fEndSeq,
      fParentSegment: last === undefined ? null : last.fSegmentId,
    };
    await sessionSegments.table(rdb).insert({
      f_session_id: id,
      f_segment_id: row.fSegmentId,
      f_start_seq: row.fStartSeq,
      f_end_seq: row.fEndSeq,
      f_parent_segment: row.fParentSegment,
      f_created_at: segment.fCreatedAt,
    });
    const links = sessionEvents.table(rdb);
    await links.update(
      { f_segment_id: row.fSegmentId },
      E.and(
        E.eq(links.f_session_id, id),
        E.between(links.f_sequence, row.fStartSeq, row.fEndSeq),
        E.isNull(links.f_segment_id),
      ),
    );
    return row;
  }

  async #getLastSegment(rdb: Database, id: string): Promise<SegmentRow | undefined> {
    const segments = sessionSegments.table(rdb);
    for await (const row of segments
      .select({
        fSegmentId: segments.f_segment_id,
        fStartSeq: segments.f_start_seq,
        fEndSeq: segments.f_end_seq,
        fParentSegment: segments.f_parent_segment,
      })
      .where(E.eq(segments.f_session_id, id))
      .orderBy("f_segment_id", "desc")
      .limit(1)) {
      return {
        fSegmentId: row.fSegmentId,
        fStartSeq: row.fStartSeq,
        fEndSeq: row.fEndSeq,
        fParentSegment: row.fParentSegment === null ? null : row.fParentSegment,
      };
    }
    return undefined;
  }

  async #deleteBridgeTail(
    rdb: Database,
    id: string,
    fromSequence: number,
  ): Promise<readonly string[]> {
    // **有子会话继承这段区间就拒绝**（不是 warn）：截断把父的前缀砍掉之后，子会话读出来的行会静默变少；
    // 下一次整理会把这个缺口抄成子会话自己的行并删掉继承行，缺口就**永久固化**了。
    // 拒绝把损失挡在「造成它的那一步」，而不是留给整理去发现（那时证据已经被物化吃掉）。
    const inherited = await inheritedChildrenOf(rdb, id, fromSequence);
    if (inherited.length > 0) {
      throw new SessionStoreError(
        "SESSION_PREFIX_IN_USE",
        "session " +
          JSON.stringify(id) +
          " cannot drop its tail from seq " +
          String(fromSequence) +
          ": " +
          inherited.join(", ") +
          " inherit its prefix up to a later seq (materialize or delete them first)",
      );
    }
    const links = sessionEvents.table(rdb);
    const rows = await links.delete(
      E.and(E.eq(links.f_session_id, id), E.gte(links.f_sequence, fromSequence)),
      ["f_event_id"],
    );
    // 段跟着行一起收：被截断到段内的那次压缩已经不存在了，留着它会指到不存在的区间。
    const segments = sessionSegments.table(rdb);
    await segments.delete(
      E.and(E.eq(segments.f_session_id, id), E.gte(segments.f_end_seq, fromSequence)),
    );
    // 回合也收：跨过截断点的那个回合收回成 open（父会话的回合行不在本会话名下，不会被这里动到）。
    await truncateTurns(rdb, id, fromSequence);
    // 附件引用跟着被删的事件行走。
    await deleteAttachmentRefsFrom(rdb, id, fromSequence);
    return rows.map((row) => row.f_event_id);
  }

  // 删除**只删会话行**与它自己的派生行：桥接行（`t_session_events`）与继承行一条都不碰。
  //
  // 为什么：子会话的前缀是靠「父的桥接行 + 自己的继承行」读出来的。删父会话时若把这两样一起删，
  // 子会话当场读不出来（而且不可恢复）。所以删除是「即时、不检查子会话」的，关联表留给整理：
  // 整理先物化（把前缀补成子会话自己的桥接行）、再按「没有会话行、也没有继承行引用」收桥接行。
  // 判据见 `.agents/designs/20261209-会话日志、派生与继承.md` 的「设计与边界」6（删除只删会话行）。
  async #deleteSession(rdb: Database, id: string): Promise<readonly string[]> {
    await deleteTurns(rdb, id);
    await this.#deleteSessionStatsRows(rdb, [id]);
    const table = sessions.table(rdb);
    await table.delete(E.eq(table.f_session_id, id));
    await this.#pruneWorkspace(rdb, [id]);
    // 没有事件行被删：返回值恒为空数组（调用方的「刷新用量引用标记」那一步因此是空转，见 maintenance）。
    return [];
  }

  async #deleteSessions(
    rdb: Database,
    ids: string[],
  ): Promise<{ deleted: number; eventIds: readonly string[] }> {
    if (ids.length === 0) return { deleted: 0, eventIds: [] };
    for (const id of ids) {
      await deleteTurns(rdb, id);
    }
    await this.#deleteSessionStatsRows(rdb, ids);
    const table = sessions.table(rdb);
    let deleted = 0;
    for await (const row of table.select({ n: count() }).where(E.inList(table.f_session_id, ids))) {
      deleted = Number(row.n);
    }
    await table.delete(E.inList(table.f_session_id, ids));
    await this.#pruneWorkspace(rdb, ids);
    // 同 `#deleteSession`：桥接行留着（子会话可能还在借前缀），事件 id 一个都没删。
    return { deleted, eventIds: [] };
  }

  async #deleteSessionStatsRows(rdb: Database, ids: readonly string[]): Promise<void> {
    for (const id of ids) await deleteSessionStats(rdb, id);
  }

  async #pruneWorkspace(rdb: Database, ids: readonly string[]): Promise<void> {
    await pruneWorkspaceDocuments(rdb, ids);
  }
}
