// handle 模型契约（上游 SessionPersistence）：创建 / 打开 / 快照 / 日志读取与已存储 revision。
//
// 门面（admin/store.ts）只装配与转发，实现都在这里；端口见 ./store-ports.ts。
import {
  SessionId as toSessionId,
  SessionLogOffset,
  type SessionHeader,
  type SessionId,
} from "@morlay/dsh-session/contract";
import {
  SESSION_FORK_INHERITED_COUNT_MISMATCH,
  SessionAlreadyExistsError,
  SessionPersistenceNotFoundError,
  checkForkSource,
  materializeCreateHeader,
  validateStoredEvents,
} from "@morlay/dsh-session-persistence";
import type {
  SessionAccess,
  SessionHandle,
  SessionPersistenceCreateOptions,
  SessionPersistenceListOptions,
  SessionPersistenceOpenOptions,
  SessionPersistenceSnapshot,
  SessionPersistenceStatOptions,
} from "@morlay/dsh-session-persistence/contract";
import { RdbSessionHandle } from "./handles.ts";
import { repairReadView } from "./read-view/index.ts";
import { rowToMeta } from "./log/rows.ts";
import type { StorePorts } from "./store-ports.ts";
import { upstreamCodedError } from "./upstream-errors.ts";


/**
 * handle 模型：创建、打开、快照、日志读取与已存储 revision。
 * @param deps - 数据面端口。
 * @returns 契约方法（门面逐个转发）。
 */
export function createHandleModel(deps: StorePorts) {
  return {
    async create(
      header: SessionHeader,
      options?: SessionPersistenceCreateOptions,
    ): Promise<SessionHandle> {
      options?.signal?.throwIfAborted();
      const snapshot = materializeCreateHeader(header);
      if (snapshot.isSeeded && options?.inheritedEventCount === undefined) {
        throw new TypeError("seeded session metadata requires an inherited event count");
      }
      const inheritedEventCount = SessionLogOffset(options?.inheritedEventCount ?? 0);
      if (!snapshot.isSeeded && inheritedEventCount !== 0) {
        throw new TypeError("unseeded session metadata inherited event count must be 0");
      }
      const source = options?.parentSource;
      if (source !== undefined) {
        // fork 源的一致性（上游 `checkForkSource`）：seeded 头的继承数必须等于 `endSeq`（不等按
        // `SESSION_FORK_INHERITED_COUNT_MISMATCH` 抛），`continuation` 从 `endSeq` 起连续；都在读父之前判。
        const mismatch = checkForkSource(
          snapshot.id,
          snapshot,
          options?.inheritedEventCount === undefined
            ? undefined
            : Number(options.inheritedEventCount),
          { endSeq: Number(source.endSeq), continuation: source.continuation },
        );
        if (mismatch !== undefined) {
          throw upstreamCodedError(SESSION_FORK_INHERITED_COUNT_MISMATCH, mismatch);
        }
      }
      await deps.ready();
      options?.signal?.throwIfAborted();
      if (
        deps.tracker.hasPending(snapshot.id) ||
        (await deps.backend().reads.getSession(snapshot.id)) !== undefined
      ) {
        throw new SessionAlreadyExistsError(snapshot.id);
      }
      // 上游把 fork 的历史交在 `create` 里：`parentSource` 给共享的父前缀长度 `endSeq` 与续写批次
      // `continuation`（继承标记 + 修复闭合，从 seq `endSeq` 起），并据此推进它那边的 `storedCount`；
      // 不落库声明就与存储对不上，所以这一步必须发生。
      //
      // 落法是**前缀共享**：前缀（`seq 0..endSeq-1`）的事件行本来就是父会话那一份，只复制桥接行；
      // 切点之后的事件（继承标记、合成闭合）才写新行。整段重写前缀等于同一份日志存两份
      // （真机 19692 条 / 30MB，约 18 秒），而事件行被多个会话引用是这张表本来的用法
      // （删会话只删桥接行，孤儿事件行交给「数据整理」回收）。
      // 只要给了 `parentSource` 就走 fork 路径（上游同口径）：`endSeq=0` 且 `continuation` 为空的 fork
      // 同样要校验父存在，并建出「空前缀」的继承关系，不能退化成普通建会话。
      if (source !== undefined) {
        const shared = Number(source.endSeq);
        await deps
          .writePath()
          .createFork(
            snapshot,
            inheritedEventCount,
            { sessionId: source.sessionId, length: shared },
            source.continuation,
          );
        deps.tracker.registerCreated(snapshot, inheritedEventCount);
        deps.tracker.materialized(snapshot.id);
        return deps.tracker.adopt(
          new RdbSessionHandle(deps.host(), snapshot.id, snapshot, "write", {
            cursor: shared + source.continuation.length,
            materialized: true,
            inheritedEventCount,
          }),
        );
      }
      deps.tracker.registerCreated(snapshot, inheritedEventCount);
      return deps.tracker.adopt(
        new RdbSessionHandle(deps.host(), snapshot.id, snapshot, "write", {
          cursor: 0,
          materialized: false,
          inheritedEventCount,
        }),
      );
    },

    async open(
      id: SessionId,
      access: SessionAccess,
      options?: SessionPersistenceOpenOptions,
    ): Promise<SessionHandle> {
      options?.signal?.throwIfAborted();
      await deps.ready();
      options?.signal?.throwIfAborted();
      const pending = deps.tracker.pendingOf(id);
      if (access === "read") {
        if (pending !== undefined) {
          return deps.tracker.adopt(
            new RdbSessionHandle(deps.host(), id, pending.header, "read", {
              cursor: 0,
              materialized: false,
              inheritedEventCount: pending.inheritedEventCount,
            }),
          );
        }
        // **惰性 open**（契约面行为变更，见 `RdbSessionHandle.read` 的 JSDoc）：读句柄不再为了"知道
        // cursor"而整段读一次——会话行里就有 head 与 seed 长度。校验与读视图修复挪到第一次**整段**
        // `read()`：窗口读不该为整段校验付钱。
        const row = await deps.backend().reads.getSession(id);
        if (row === undefined) throw new SessionPersistenceNotFoundError(id);
        const head = row.fHeadSequence;
        if (Number.isSafeInteger(head) && head >= -1) {
          return deps.tracker.adopt(
            new RdbSessionHandle(deps.host(), id, rowToMeta(row), "read", {
              cursor: head + 1,
              materialized: true,
              inheritedEventCount: SessionLogOffset(row.fSeedLength ?? 0),
            }),
          );
        }
        // 兜底：会话行没有可用的 head（老库 / 异常行）→ 退回旧行为，open 时读整段（含校验）。
        const log = await deps.readPath().readLog(id, {}, options?.signal);
        if (log === undefined) throw new SessionPersistenceNotFoundError(id);
        repairReadView(log.events);
        validateStoredEvents(log.meta, log.events);
        return deps.tracker.adopt(
          new RdbSessionHandle(deps.host(), id, log.meta, "read", {
            cursor: log.events.length,
            materialized: true,
            inheritedEventCount: SessionLogOffset(log.inheritedEventCount),
          }),
        );
      }
      deps.tracker.claimWrite(id);
      try {
        if (pending !== undefined) {
          return deps.tracker.adopt(
            new RdbSessionHandle(deps.host(), id, pending.header, "write", {
              cursor: pending.cursor,
              materialized: false,
              inheritedEventCount: pending.inheritedEventCount,
            }),
          );
        }
        const log = await deps.readPath().readLog(id, {}, options?.signal);
        if (log === undefined) throw new SessionPersistenceNotFoundError(id);
        repairReadView(log.events);
        validateStoredEvents(log.meta, log.events);
        if (log.migrated && log.events.length !== log.storedCount) {
          await deps.writePath().rewriteMigratedLog(id, log);
        }
        deps.writeGuard.confirmHead(id, log.events.at(-1)?.seq ?? -1);
        return deps.tracker.adopt(
          new RdbSessionHandle(deps.host(), id, log.meta, "write", {
            cursor: log.events.length,
            materialized: true,
            inheritedEventCount: SessionLogOffset(log.inheritedEventCount),
            ...(log.tornFrom === undefined ? {} : { tornTruncateTo: log.tornFrom }),
          }),
        );
      } catch (error: unknown) {
        deps.tracker.releaseClaim(id);
        throw error;
      }
    },

    async stat(
      id: SessionId,
      options?: SessionPersistenceStatOptions,
    ): Promise<SessionPersistenceSnapshot | undefined> {
      options?.signal?.throwIfAborted();
      await deps.ready();
      options?.signal?.throwIfAborted();
      const pending = deps.tracker.pendingOf(id);
      // 还没落库的会话没有存储末端（也没有行）：`eventCount` 缺省，消费方据此退回整段读。
      if (pending !== undefined) return { header: pending.header, revision: pending.revision };
      const row = await deps.backend().reads.getSession(id);
      if (row === undefined) return undefined;
      return {
        header: rowToMeta(row),
        revision: deps.revisionOf(row),
        // 逻辑事件数：会话行里就有 head 指针（`f_head_sequence`），不必再 count 一次事件行。
        eventCount: row.fHeadSequence + 1,
      };
    },

    async list(
      options?: SessionPersistenceListOptions,
    ): Promise<readonly SessionPersistenceSnapshot[]> {
      const signal = options?.signal;
      const snapshots: SessionPersistenceSnapshot[] = [];
      const listed = new Set<SessionId>();
      for (const [id, pending] of deps.tracker.pendingEntries()) {
        snapshots.push({ header: pending.header, revision: pending.revision });
        listed.add(id);
      }
      signal?.throwIfAborted();
      await deps.ready();
      signal?.throwIfAborted();
      for (const row of await deps.backend().reads.listSessions()) {
        if (listed.has(toSessionId(row.fSessionId))) continue;
        snapshots.push({ header: rowToMeta(row), revision: deps.revisionOf(row) });
      }
      return snapshots;
    },

    // 会话行 → header + 继承前缀长度：只读会话行，不读日志（load 会把整段事件拉回来）。
    async headerOf(
      id: string,
      signal?: AbortSignal,
    ): Promise<{ header: SessionHeader; inheritedEventCount: number } | undefined> {
      signal?.throwIfAborted();
      await deps.ready();
      signal?.throwIfAborted();
      const row = await deps.backend().reads.getSession(id);
      if (row === undefined) return undefined;
      return { header: rowToMeta(row), inheritedEventCount: row.fSeedLength ?? 0 };
    },

    // 快照列表（含继承前缀账目）：源 spec 的 branch 用例比对 fork 前后的前缀。
    listSnapshots(signal?: AbortSignal) {
      return deps.readPath().listSnapshots(signal);
    },

    // 已存储的 revision：源 spec 的 branch 用例断言 rewind 之后 revision 变了。
    readStoredRevision(id: SessionId, signal?: AbortSignal) {
      return deps.readPath().readStoredRevision(id, signal);
    },
  };
}
