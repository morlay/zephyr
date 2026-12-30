// fork 源的契约语义（上游 `create` 的 `parentSource`）：创建前的一致性校验、等父写者落盘、
// 父必须存在且已存储的事件覆盖到 `endSeq`。
//
// 契约原文见 `vendor/.../session/session-persistence/src/index.ts` 的 `SessionPersistence.create`；
// 参考实现是上游 jsonl（`create` / `forkPrefix`）与 sqlite（`create` / `createFork`）。
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { SessionPersistenceNotFoundError } from "@morlay/dsh-session-persistence";
import { RdbSessionHandle } from "../store/handles.ts";
import { readInheritance } from "../store/inheritance.ts";
import { mount } from "../../__tests__/support/base.ts";
import { implOf } from "../../__tests__/support/impl.ts";

/** `parentSource` 的构造：源会话、切点、续写批次。 */
function parentSourceOf(
  sessionId: string,
  endSeq: number,
  continuation: readonly SessionEvent[] = [],
) {
  return { sessionId: SessionId(sessionId), endSeq: SessionLogOffset(endSeq), continuation };
}

/** 一条继承标记（fork 的续写批次第一条的常态形状）。 */
function seedMarker(seq: number): SessionEvent {
  return { type: "session/end-seed", seq: SessionSeq(seq), time: 1, data: { inherited: true } };
}

describe("fork 源（parentSource）的创建前提", () => {
  test("seeded 头的 inheritedEventCount 与 endSeq 不等：读父之前就按契约码拒（父不存在也报这个）", async () => {
    const mounted = await mount();
    try {
      await expect(
        mounted.persistence.create(
          { ...meta("fork-mismatch"), isSeeded: true },
          {
            inheritedEventCount: SessionLogOffset(3),
            parentSource: parentSourceOf("no-such-parent", 6),
          },
        ),
      ).rejects.toMatchObject({
        code: "SESSION_FORK_INHERITED_COUNT_MISMATCH",
        message: 'session "fork-mismatch": fork inherits 3 events but shares 6 with its parent',
      });
    } finally {
      await mounted.dispose();
    }
  });

  test("continuation 不从 endSeq 起连续：按上游 assertContiguous 的文案拒", async () => {
    const mounted = await mount();
    try {
      await expect(
        mounted.persistence.create(
          { ...meta("fork-gap"), isSeeded: true },
          {
            inheritedEventCount: SessionLogOffset(6),
            parentSource: parentSourceOf("no-such-parent", 6, [seedMarker(7)]),
          },
        ),
      ).rejects.toThrow('append seq mismatch for "fork-gap": expected 6 at index 0, got 7');
    } finally {
      await mounted.dispose();
    }
  });

  test("父不存在：抛 SessionPersistenceNotFoundError（不再静默建出空前缀子会话）", async () => {
    const mounted = await mount();
    try {
      await expect(
        mounted.persistence.create(
          { ...meta("fork-orphan"), isSeeded: true },
          { inheritedEventCount: SessionLogOffset(0), parentSource: parentSourceOf("ghost", 0) },
        ),
      ).rejects.toBeInstanceOf(SessionPersistenceNotFoundError);
    } finally {
      await mounted.dispose();
    }
  });

  test("父已存储的事件数不足 endSeq：按契约码拒", async () => {
    const mounted = await mount();
    try {
      const parent = await mounted.persistence.create(meta("short-parent"));
      try {
        await parent.append(turnLog(0, 1));
      } finally {
        await parent.close();
      }
      await expect(
        mounted.persistence.create(
          { ...meta("fork-short"), isSeeded: true },
          {
            inheritedEventCount: SessionLogOffset(8),
            parentSource: parentSourceOf("short-parent", 8),
          },
        ),
      ).rejects.toMatchObject({
        code: "SESSION_FORK_PREFIX_NOT_PERSISTED",
        message: 'Parent Session "short-parent" is not persisted through 8 events',
      });
    } finally {
      await mounted.dispose();
    }
  });
});

describe("fork 源要等父的写者落盘", () => {
  test("父的写句柄还有未落盘的事件：先等它落盘再读前缀（前缀读得全）", async () => {
    const mounted = await mount();
    try {
      const parent = implOf(
        RdbSessionHandle,
        await mounted.persistence.create(meta("buffered-parent")),
        "父的写句柄",
      );
      const events = turnLog(0, 1);
      for (const event of events) parent.enqueueLive(event, () => undefined);
      // 此刻父的事件只在写缓冲里（批窗未到）：不等它落盘，前缀读不到，fork 会被判「前缀不足」。
      const child = await mounted.persistence.create(
        { ...meta("fork-waits"), isSeeded: true },
        {
          inheritedEventCount: SessionLogOffset(events.length),
          parentSource: parentSourceOf("buffered-parent", events.length),
        },
      );
      await child.close();
      const log = await mounted.persistence.load(SessionId("fork-waits"));
      expect(log.events.map((event) => event.seq)).toEqual(events.map((event) => event.seq));
      await parent.close();
    } finally {
      await mounted.dispose();
    }
  });
});

describe("endSeq=0 的 fork", () => {
  test("父存在时照建：空前缀记成继承行，续写批次写自己的段", async () => {
    const mounted = await mount();
    try {
      const parent = await mounted.persistence.create(meta("zero-parent"));
      try {
        // 空会话要物化（`flush`）才有会话行：未物化的父不存在。
        await parent.flush();
      } finally {
        await parent.close();
      }
      const empty = await mounted.persistence.create(
        { ...meta("fork-zero-empty"), isSeeded: true },
        {
          inheritedEventCount: SessionLogOffset(0),
          parentSource: parentSourceOf("zero-parent", 0),
        },
      );
      await empty.close();
      expect((await mounted.persistence.load(SessionId("fork-zero-empty"))).events).toEqual([]);

      const child = await mounted.persistence.create(
        { ...meta("fork-zero"), isSeeded: true },
        {
          inheritedEventCount: SessionLogOffset(0),
          parentSource: parentSourceOf("zero-parent", 0, [seedMarker(0)]),
        },
      );
      await child.close();
      const log = await mounted.persistence.load(SessionId("fork-zero"));
      expect(log.events.map((event) => event.seq)).toEqual([0]);
      expect(log.inheritedEventCount).toBe(0);
      expect(
        await readInheritance(mounted.persistence.backend.database, "fork-zero"),
        "空前缀也留一条继承行（`uptoSeq` 为 -1 表示不借父的行）",
      ).toMatchObject({ parentSessionId: "zero-parent", uptoSeq: -1, uptoEventId: "" });
    } finally {
      await mounted.dispose();
    }
  });
});
