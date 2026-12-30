import { randomUUID } from "node:crypto";
import {
  SessionLogOffset,
  type SessionEvent,
  type SessionHeader,
  type SessionId,
} from "@morlay/dsh-session/contract";
import {
  SessionPersistenceNotFoundError,
  validateStoredEvents,
} from "@morlay/dsh-session-persistence";
import type { Backend, BackendTx, EventInsert } from "../backend.ts";
import type { WriteGuard } from "../write-guard.ts";
import type { MaintenanceGate } from "./maintenance-gate.ts";
import type { RdbBackendTracker } from "./handles.ts";
import { EVENT_ENCODING } from "../version.ts";
import { eventDimensions } from "../event-shape.ts";
import { usageRowOf, type EventUsageRow } from "./log/usage-row.ts";
import { sealOwnEvents } from "./read-view/index.ts";

import { applyTurns, copyTurnPrefix, deleteTurns, readTurnCut } from "./session-turns.ts";
import { bridgeAtSeq, deleteInheritance, prefixLengthOf, writeInheritance } from "./inheritance.ts";
import { restoreRewind, rewindSession, type KeepLengthOf, type RewindOutcome } from "./rewind.ts";
import { SessionStoreError } from "../errors.ts";
import { applyAttachmentRefs } from "./attachments.ts";
import { SESSION_FORK_PREFIX_NOT_PERSISTED, upstreamCodedError } from "./upstream-errors.ts";

function maxEventTime(events: readonly { readonly time?: number }[]): number | undefined {
  let max: number | undefined;
  for (const event of events) {
    const time = event.time;
    if (typeof time !== "number") continue;
    if (max === undefined || time > max) max = time;
  }
  return max;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

export interface WritePathDeps {
  readonly ready: Promise<void>;
  backend(): Backend;
  readonly tracker: RdbBackendTracker;
  readonly writeGuard: WriteGuard;
  /** 维护门：整理期间挡住写（见 `maintenance-gate.ts`）。 */
  readonly maintenance: MaintenanceGate;
  readonly logger: { warn(message: string): void };
  /** 配平规则（`rewindKeepLength`）：悬空的 `step/start` 一并丢掉。 */
  keepLength: KeepLengthOf;
  /**
   * 截断之后把内存里的 log 与派生水位一起收口（活会话才需要）。
   * @returns 保留段里最后一个 `turn/start` 的 turn（没有活会话时 `undefined`）。
   */
  truncateLive(id: SessionId, newLength: number): number | undefined;
  /** 截断之后把**写句柄**的已写水位对齐到 `newLength`（活会话才需要；库的 head 已经先复位了）。 */
  truncateWriter(id: SessionId, newLength: number): void;
  /**
   * 这个会话的落盘表示变了（上游 `session-persistence/flush` 的记账点）：创建、追加、截断、整段重写都在
   * 事务提交之后记一笔。合窗与发射归持久化行（`notifyFlushed` / `drainFlushed`），写路径只管报。
   */
  notifyFlushed(id: SessionId): void;

  /**
   * 等一个会话的 open writer 把已接受的事件落盘（上游 `create` 的「wait for an open writer of the parent」）。
   * fork 读父前缀之前调：父的写缓冲里可能还压着刚接受的事件，直接读库读到的是旧 head。
   * @param id - 父会话。
   */
  settleWriter(id: SessionId): Promise<void>;

  readLog(
    id: SessionId,
  ): Promise<
    { meta: SessionHeader; inheritedEventCount: number; events: SessionEvent[] } | undefined
  >;
}

/**
 * 写侧：空会话落地、批量追加、统计旁路累加与重算、迁移后重写。
 *
 * 事务边界都在这里；`session-store.ts` 只负责装配与契约转发。
 */
export function createWritePath(deps: WritePathDeps) {
  return {
    async materializeEmpty(
      meta: SessionHeader,
      inheritedEventCount: SessionLogOffset,
    ): Promise<void> {
      await deps.ready;
      await deps.maintenance.wait();
      await deps.backend().transaction(async (tx) => {
        await tx.upsertSession({ meta, inheritedEventCount }, randomUUID());
        await tx.bumpRevision(meta.id);
      });
      deps.tracker.materialized(meta.id);
      deps.writeGuard.confirmHead(meta.id, -1);
      deps.notifyFlushed(meta.id);
    },

    /**
     * 落一条 fork 出来的子会话：**前缀一行不复制**——只写 1 行继承、复制前缀的回合行、写切点之后的事件。
     *
     * 为什么不复制前缀：前缀的事件行本来就是父会话那一份，复制一遍等于同一份日志存两份
     * （真机 5 万行桥接行 2.8 s，且随会话规模线性长）。读路径按继承行把父段拼回自己的段前面即可
     * （见 `.agents/designs/20261209-会话日志、派生与继承.md`）。切点**只读回合表**，不扫事件表。
     * @param meta - 子会话头。
     * @param inheritedEventCount - 继承前缀长度（记在会话行上）。
     * @param source - 前缀来自哪个会话、取它前多少条（切点之后的起点）。
     * @param events - 切点之后要新写的事件（继承标记与修复闭合），`seq` 从 `source.length` 起连续。
     */
    async createFork(
      meta: SessionHeader,
      inheritedEventCount: SessionLogOffset,
      source: { readonly sessionId: SessionId; readonly length: number },
      events: readonly SessionEvent[],
    ): Promise<void> {
      await deps.ready;
      await deps.maintenance.wait();
      // 上游 `create` 的契约：先等父会话的 open writer 把已接受的事件落盘，再读父的前缀。
      await deps.settleWriter(source.sessionId);
      // 父必须存在：不存在就是 `SessionPersistenceNotFoundError`（上游 `create` 的 `@throws`）。
      if ((await deps.backend().reads.getSession(source.sessionId)) === undefined) {
        throw new SessionPersistenceNotFoundError(source.sessionId);
      }
      const first = events[0];
      if (first !== undefined && first.seq !== source.length) {
        throw new TypeError(
          `fork "${meta.id}": 切点之后的第一条事件 seq 必须是 ${source.length}，实际 ${String(first.seq)}`,
        );
      }
      sealOwnEvents(events);
      validateStoredEvents(meta, [...events]);
      // 读路径边界（含）：前缀的最后一行。子会话自己的行从它之后开始。
      const uptoSeq = source.length - 1;
      let confirmedHead = uptoSeq;
      await deps.backend().transaction(async (tx) => {
        const scoped = tx.database;
        // 父已存储的日志必须覆盖 `[0, endSeq-1]`，一条不缺（按父的日志视图数：软删行不算、多级 fork 的
        // 前缀在祖先段里）。不够就 fail loud——原来这里会静默建出一条「空前缀」子会话。
        if (
          uptoSeq >= 0 &&
          (await prefixLengthOf(scoped, source.sessionId, uptoSeq)) < source.length
        ) {
          throw upstreamCodedError(
            SESSION_FORK_PREFIX_NOT_PERSISTED,
            'Parent Session "' +
              source.sessionId +
              '" is not persisted through ' +
              String(source.length) +
              " events",
          );
        }
        await tx.upsertSession({ meta, inheritedEventCount }, randomUUID());
        // 切点只读回合表：父前缀覆盖到的最后一个完整闭合回合（前缀切在回合中间时，就是它之前的一回合）。
        const uptoTurn = (await readTurnCut(scoped, source.sessionId, uptoSeq)) ?? 0;
        // 锚点：切点那一行的事件 id。沿父会话的**日志视图**找（多级 fork 时它可能来自更上一层的段），
        // 同时写进继承行——只记 seq 的话，父被截断后同一 seq 换成别的事件，子会话的前缀会静默变成别的内容。
        const anchor = await bridgeAtSeq(scoped, source.sessionId, uptoSeq);
        await writeInheritance(scoped, {
          sessionId: meta.id,
          parentSessionId: source.sessionId,
          uptoTurn,
          uptoSeq,
          uptoEventId: anchor?.fEventId ?? "",
          mode: "fork",
          createdAt: meta.createdAt,
        });
        await copyTurnPrefix(scoped, source.sessionId, uptoSeq, meta.id);
        const appended = await appendEventTail(tx, meta, events, {
          parentId: anchor?.fEventId ?? "",
          nextSeq: source.length,
        });
        await tx.updateHeadAndRevision(
          meta.id,
          appended.headEventId,
          appended.headSequence,
          maxEventTime(events),
        );
        confirmedHead = appended.headSequence;
      });
      deps.writeGuard.confirmHead(meta.id, confirmedHead);
      deps.tracker.materialized(meta.id);
      // 统计是派生表、按事件行重算，与「整理数据」的重建同一口径。**不阻塞 fork**：它是派生数据，
      // 这里等它等于让一次派生多背一次全库聚合；统计页下次打开时它已在。
      void this.rebuildSessionStats(meta.id);
      deps.notifyFlushed(meta.id);
    },

    async appendBatch(
      meta: SessionHeader,
      inheritedEventCount: SessionLogOffset,
      events: readonly SessionEvent[],
      tornTruncateTo?: number,
    ): Promise<boolean> {
      await deps.ready;
      // 整理期间挂起：整理在读整张表重建统计，写进来的一批会落在它的窗口之外。
      await deps.maintenance.wait();
      if (events.length === 0) return false;

      // 本仓库自造的事件类型落库前补上 `ignorable` 信封：不补的话上游那道校验连写入都拒。
      sealOwnEvents(events);
      // 事件被拒（fail closed）时原样抛上游的 SessionFormatUnsupportedError：上游契约按**类型**断言它，
      // 换类型或往那个对象上挂 code 都会让契约红（同一个错误也不该有两种身份）。它不是域码——
      // 域码表里没有「事件被拒」，理由见 `contract/session-failure.contract.ts`。
      validateStoredEvents(meta, [...events]);

      let confirmedHead = -1;
      await deps.backend().transaction(async (tx) => {
        if (tornTruncateTo !== undefined) {
          await tx.deleteBridgeTail(meta.id, tornTruncateTo);
          const prev = await tx.getPrevBridge(meta.id, tornTruncateTo - 1);
          if (prev === undefined) {
            await tx.updateHead(meta.id, "", -1);
          } else {
            await tx.updateHead(meta.id, prev.fEventId, prev.fSequence);
          }
        }
        await tx.upsertSession({ meta, inheritedEventCount }, randomUUID());
        const head = await tx.getHead(meta.id);

        deps.writeGuard.assertNoConcurrentWriter(meta.id, head.fHeadSequence);
        const appended = await appendEventTail(tx, meta, events, {
          parentId: head.fHeadEventId,
          nextSeq: head.fHeadSequence + 1,
        });
        await tx.updateHeadAndRevision(
          meta.id,
          appended.headEventId,
          appended.headSequence,
          maxEventTime(events),
        );
        confirmedHead = appended.headSequence;
      });

      deps.writeGuard.confirmHead(meta.id, confirmedHead);
      deps.tracker.materialized(meta.id);
      // 会话级汇总**只由 rebuild 写**（口径 = 本会话视图，含继承前缀）：累加看不出前缀，
      // 与 rebuild 并存就会漂（见 `stats-rebuild.ts` 的文件头与 `.agents/designs/20261209-会话日志、派生与继承.md` 的「设计与边界」3）。
      deps.notifyFlushed(meta.id);
      await this.rebuildSessionStats(meta.id);
      return true;
    },

    // 重算一个会话的两张汇总表（口径 = 本会话视图，含继承前缀）：append / fork / 整段重写之后都调它，
    // 它是这两张表的**唯一写入口**。失败只 warn（派生数据可重建）。
    async rebuildSessionStats(id: SessionId): Promise<void> {
      await deps.ready;
      try {
        await deps.backend().rebuildSessionStats(id);
      } catch (error: unknown) {
        deps.logger.warn(
          `session-rdb: session stats for "${id}" not rebuilt (${describeError(error)})`,
        );
      }
    },

    // 重算这些用量行的引用标记（会话删除 / 日志重写之后：消失的引用要让孤儿行退出统计）。
    async refreshEventUsageFlags(eventIds: readonly string[]): Promise<void> {
      const unique = [...new Set(eventIds)];
      if (unique.length === 0) return;
      try {
        await deps.backend().refreshEventUsageFlags(unique);
      } catch (error: unknown) {
        deps.logger.warn(
          `session-rdb: usage reference flags not refreshed (${describeError(error)})`,
        );
      }
    },

    // rewind（就地截断 / 恢复）：软删 `[atSeq, head]` 的桥接行，可恢复。
    //
    // 与覆盖导入的区别是语义：那边换掉整段日志（真删），这边只是标记，恢复窗口内内容必须留着
    // （所以附件引用不删、事件行不删）。活会话的 log 与派生水位在同一收口点复位。
    async rewind(
      id: SessionId,
      atSeq: number,
      options: { readonly restore?: boolean } = {},
    ): Promise<RewindOutcome> {
      await deps.ready;
      await deps.maintenance.wait();
      // 在途写（还没落库的事件）先拒：截断期间有写会让 seq 与墓碑对不上。
      if (deps.tracker.hasPending(id)) {
        throw new SessionStoreError(
          "SESSION_REWIND_LIVE",
          "session " + String(id) + " has in-flight writes; rewind refused",
        );
      }
      const backend = deps.backend();
      let outcome: RewindOutcome = {
        keptLength: atSeq,
        softDeletedEvents: 0,
        softDeletedSessions: [],
      };
      await backend.transaction(async (tx) => {
        const head = await tx.getHead(id);
        // 破坏性动作：另一位写者在本实例认领之后提交过就拒绝（与 append / 覆盖导入同一口径）。
        if (!deps.writeGuard.has(id)) deps.writeGuard.confirmHead(id, head.fHeadSequence);
        deps.writeGuard.assertNoConcurrentWriter(id, head.fHeadSequence);
        outcome =
          options.restore === true
            ? await restoreRewind(tx.database, String(id), atSeq)
            : await rewindSession(tx.database, String(id), atSeq, { keepLength: deps.keepLength });
      });
      deps.writeGuard.confirmHead(id, outcome.keptLength - 1);
      const lastTurn = deps.truncateLive(id, outcome.keptLength);
      // 写句柄是**第二份水位**：不复位它，截断之后写进来的事件会因为 `seq < cursor` 被整批丢掉，
      // 库里再也长不出那段（真机上就是「重发没反应 + 读历史 skipped seq」）。
      deps.truncateWriter(id, outcome.keptLength);
      deps.notifyFlushed(id);
      outcome = { ...outcome, ...(lastTurn === undefined ? {} : { lastTurn }) };
      await this.rebuildSessionStats(id);
      return outcome;
    },

    // 覆盖导入：截断、重写、head 复位与 seed 长度收缩在同一个事务里。
    //
    // 拆成「先 rewind 再 append」时中途失败会留下「原会话已清空、新内容没写」；而 seed 长度不跟着
    // 新 head 收缩会让读出来的 inheritedEventCount 大于日志长度，整个会话读不出来。
    async replaceSessionLog(
      id: SessionId,
      meta: SessionHeader,
      inheritedEventCount: SessionLogOffset,
      events: readonly SessionEvent[],
    ): Promise<void> {
      await deps.ready;
      await deps.maintenance.wait();
      sealOwnEvents(events);
      validateStoredEvents(meta, [...events]);
      let removed: readonly string[] = [];
      await deps.backend().transaction(async (tx) => {
        const head = await tx.getHead(id);
        // 覆盖是破坏性动作：另一位写者在本实例认领之后提交过，就拒绝（与 append / rewind 同一口径）。
        if (!deps.writeGuard.has(id)) deps.writeGuard.confirmHead(id, head.fHeadSequence);
        deps.writeGuard.assertNoConcurrentWriter(id, head.fHeadSequence);
        removed = await tx.deleteBridgeTail(id, 0);
        // 整段换成新日志：前缀被物化进自己的行，继承行与旧回合行都不再成立（物化是另一条显式动作）。
        await deleteInheritance(tx.database, id);
        await deleteTurns(tx.database, id);
        await tx.upsertSession({ meta, inheritedEventCount }, randomUUID());
        const appended = await appendEventTail(tx, meta, events, { parentId: "", nextSeq: 0 });
        await tx.updateHead(id, appended.headEventId, appended.headSequence);
        await tx.bumpRevision(id, maxEventTime(events));
      });
      deps.writeGuard.confirmHead(id, Math.max(events.length - 1, -1));
      deps.tracker.materialized(id);
      deps.notifyFlushed(id);
      await this.rebuildSessionStats(id);
      await this.refreshEventUsageFlags(removed);
    },

    async rewriteMigratedLog(
      id: SessionId,
      log: { meta: SessionHeader; inheritedEventCount: number; events: SessionEvent[] },
    ): Promise<void> {
      let removed: readonly string[] = [];
      await deps.backend().transaction(async (tx) => {
        // 重写会删光该会话的桥接行再重建，先做并发写者校验（与 `appendBatch` 同一个理由）：否则另一实例在
        // open 前 / 期间提交的事件会被静默丢掉；调用方刚读过这份日志，guard 没有该会话时记下当前磁盘 head。
        const head = await tx.getHead(id);
        if (!deps.writeGuard.has(id)) deps.writeGuard.confirmHead(id, head.fHeadSequence);
        deps.writeGuard.assertNoConcurrentWriter(id, head.fHeadSequence);
        removed = await tx.deleteBridgeTail(id, 0);
        // 重写把整段日志换掉：继承行与旧回合行一起作废（与覆盖导入同一口径）。
        await deleteInheritance(tx.database, id);
        await deleteTurns(tx.database, id);
        await tx.upsertSession(
          { meta: log.meta, inheritedEventCount: SessionLogOffset(log.inheritedEventCount) },
          randomUUID(),
        );
        const appended = await appendEventTail(tx, log.meta, log.events, {
          parentId: "",
          nextSeq: 0,
        });
        await tx.updateHead(id, appended.headEventId, appended.headSequence);
        await tx.bumpRevision(id, maxEventTime(log.events));
      });
      // 重写换了事件行：被删掉的那批成了孤儿（引用标记要落回 0），本会话汇总按新事件重算。
      deps.notifyFlushed(id);
      await this.rebuildSessionStats(id);
      await this.refreshEventUsageFlags(removed);
    },
  };
}

async function appendEventTail(
  tx: BackendTx,
  meta: SessionHeader,
  events: readonly SessionEvent[],
  anchor: { parentId: string; nextSeq: number },
): Promise<{ headEventId: string; headSequence: number }> {
  let parentId = anchor.parentId;
  let nextSeq = anchor.nextSeq;

  const eventRows: EventInsert[] = [];
  const usageRows: EventUsageRow[] = [];
  const bridgeRows: Array<{
    fSessionId: SessionId;
    fEventId: string;
    fSequence: number;
    fSurfaceOp: string | null;
  }> = [];
  // 事件 id 与 `events` 一一对应：附件引用按事件归属（不按会话），写索引时要用它。
  const eventIds: string[] = [];
  for (const event of events) {
    const eventId = randomUUID();
    const { kind, role, name, actionId } = eventDimensions(event);

    const raw = event;
    const { data, surfaceOp: _surfaceOp, sourceEventSeqs: _sourceEventSeqs, ...envelope } = raw;
    const row: EventInsert = {
      fEventId: eventId,
      fParentId: parentId,
      fType: event.type,
      fKind: kind,
      fRole: role,
      fName: name,
      fActionId: actionId,
      fEncoding: EVENT_ENCODING,
      fData: JSON.stringify({ ...envelope, data }),
      fCreatedAt: event.time,
    };
    eventRows.push(row);
    eventIds.push(eventId);
    // 用量行在这里一次折好（读侧维度一起物化），后端只负责插入；会话级汇总由 `rebuild` 另算。
    const usageRow = usageRowOf(row, meta.origin === "subagent");
    if (usageRow !== undefined) usageRows.push(usageRow);
    // 非 surface 事件的成员把 `surfaceOp` 声明成 `never | undefined`，所以这里读出来就是 `SurfaceOp | undefined`：
    // 不需要先断言成 surface 事件。
    const { surfaceOp } = event;
    const encodedSurfaceOp = surfaceOp === undefined ? null : JSON.stringify(surfaceOp);
    bridgeRows.push({
      fSessionId: meta.id,
      fEventId: eventId,
      fSequence: nextSeq,
      fSurfaceOp: encodedSurfaceOp,
    });
    parentId = eventId;
    nextSeq++;
  }
  if (eventRows.length > 0) await tx.insertEvents(eventRows, usageRows);
  await tx.insertBridges(bridgeRows);
  // 回合：`turn/start` 开行、`turn/end` 收行。fork 的尾巴也走这里（前缀的回合行由 fork 另复制一份）。
  await applyTurns(tx.database, meta.id, events);
  // 附件引用：同一事务里落索引（回收靠它算差集，扫事件 JSON 做不到）。
  await applyAttachmentRefs(tx.database, eventIds, events);

  if (events.some((event) => (event.type as string) === "session/title")) {
    await tx.refreshTitle(meta.id);
  }

  // 压缩段：一条 `compaction/summary` 就是一次压缩的终点（一次压缩一段），同事务登记并把区间内的
  // 桥接行盖上段号。段号会话内单调，`f_parent_segment` 指回被这次压缩覆盖的前一段。
  for (const event of events) {
    if ((event.type as string) !== "compaction/summary") continue;
    const last = await tx.getLastSegment(meta.id);
    await tx.appendSegment(meta.id, {
      fStartSeq: last === undefined ? 0 : last.fEndSeq + 1,
      fEndSeq: event.seq,
      fCreatedAt: event.time ?? 0,
    });
  }
  return { headEventId: parentId, headSequence: nextSeq - 1 };
}
