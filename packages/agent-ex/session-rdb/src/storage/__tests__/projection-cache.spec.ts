import { describe, expect, storedEventOf, test , createSessionOf } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { SessionId, SessionSeq, type SessionEvent } from "@morlay/dsh-session/contract";
import { SessionTurnOutline } from "@morlay/dsh-session";
import { SessionProjectionCacheRdb } from "@morlay/session-rdb";
import { meta, oneTurnLog } from "@morlay/dsh-session/testing";
import {
  createCtx,
  mountOnto,
  type MountedContext as Context,
} from "../../__tests__/support/base.ts";
import { recordView } from "../../data/record.ts";
import { implOf } from "../../__tests__/support/impl.ts";
import { sessionListMetadataDefinition } from "../../server/list-metadata.projection.ts";
import { numberOf, textOf } from "../../__tests__/support/sqlite.ts";

function threeTurnLog(): SessionEvent[] {
  const events: SessionEvent[] = [];
  // 造的是**盘上形状**的事件（`f_data` 那份 JSON）：走读路径同一个守卫（`storedEventOf`），
  // 而不是把对象硬转成 `SessionEvent`——这份日志里有故意缺字段的行。
  const push = (type: string, data: unknown, extra?: Record<string, unknown>): void => {
    events.push(
      storedEventOf({
        type,
        seq: SessionSeq(events.length),
        time: events.length + 1,
        data,
        ...extra,
      }),
    );
  };
  for (let turn = 1; turn <= 3; turn += 1) {
    push("turn/start", { turn });
    push("step/start", { turn, step: 1 });
    push(
      "user/message",
      {
        id: `u${String(turn)}`,
        role: "user",
        content: [{ type: "text", text: `turn ${String(turn)} input` }],
        source: { kind: "user" },
      },
      { surfaceOp: "append" },
    );
    push(
      "assistant/message",
      {
        turn,
        step: 1,
        message: {
          id: `a${String(turn)}`,
          role: "assistant",
          content: [{ type: "text", text: `answer ${String(turn)}` }],
          source: { kind: "model", provider: "mock", model: "mock" },
        },
        stream: [],
      },
      { surfaceOp: "append" },
    );
    push("step/end", { turn, step: 1 });
    push("turn/end", { turn, reason: { kind: "completed" } });
  }
  return events;
}

interface Harness {
  ctx: Context;

  dbPath?: string;
  // 用例读的是**实现**（`write` / `cachedSnapshot` / `coldSnapshot` 都在类上）：直接按类声明，
  // 不另抄一份窄形状（抄一份就得多一次断言，而且两者会各自漂）。
  cache: SessionProjectionCacheRdb;
  dispose: () => Promise<void>;
}

async function waitFor<T>(read: () => T | undefined, timeoutMs = 2000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value !== undefined) return value;
    if (Date.now() > deadline)
      throw new Error("timed out waiting for the projection cache service");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function harness(root?: string): Promise<Harness> {
  const dir = root ?? (await mkdtemp(join(tmpdir(), "projection-cache-")));
  if (root === undefined) onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const ctx = createCtx();
  await ctx.plugin(SessionTurnOutline);
  const dbPath = join(dir, "sessions.sqlite");
  const fiber = await mountOnto(ctx, {
    config: {
      type: "sqlite",
      path: dbPath,
    },
  });

  const cache = await waitFor(() => {
    const service = ctx.get("sessionProjectionCache");
    return service === undefined ? undefined : implOf(SessionProjectionCacheRdb, service, "sessionProjectionCache");
  });
  return {
    // 装配点返回的那份 ctx：服务的类型面在装配之后才成立。
    ctx: fiber.ctx,
    dbPath,
    cache,
    dispose: () => fiber.dispose(),
  };
}

// 一条检查点记录：域表 `u_session_projcache_sessions` 的 `key` 是会话 id、`value` 是整份「键 → 行」。
function checkpointDocOf(dbPath: string, sessionId: string): Record<string, unknown> {
  const db = new DatabaseSync(dbPath);
  try {
    // 域表只在检查点第一次写进库之后才存在（建表由域声明驱动）：还没写过就是「没有记录」。
    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get("u_session_projcache_sessions");
    if (table === undefined) return {};
    const row = db
      .prepare("SELECT value FROM u_session_projcache_sessions WHERE key = ?")
      .get(sessionId);
    if (row === undefined) return {};
    const doc = recordView(JSON.parse(textOf(row, "value")));
    if (doc === undefined) throw new TypeError("[projection spec] 检查点记录不是一份对象");
    return doc;
  } finally {
    db.close();
  }
}

function writeCheckpointDoc(
  dbPath: string,
  sessionId: string,
  doc: Record<string, unknown>,
): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.prepare("UPDATE u_session_projcache_sessions SET value = ? WHERE key = ?").run(
      JSON.stringify(doc),
      sessionId,
    );
  } finally {
    db.close();
  }
}

function cachedTurns(assembled: Harness, id: string): number[] | undefined {
  const live = assembled.ctx.sessions.get(SessionId(id));
  const header = live?.header ?? meta(id);
  const outline = assembled.cache.cachedSnapshot(header)?.values["turnOutline"];
  return Array.isArray(outline)
    ? outline.map((entry) => numberOf(entry, "turn"))
    : undefined;
}

describe("投影检查点增量写回", () => {
  test("只改变化的那几条、删掉消失的键，未变化的原样不动", async () => {
    const { ctx, dbPath, dispose } = await harness();
    try {
      const storage = ctx.sessionPersistence.backend.storage;

      // 检查点行经外键挂在会话行上，先让会话存在。
      const handle = await ctx.sessionPersistence.create(meta("s1"));
      await handle.append(oneTurnLog());
      await handle.close();

      await storage.putProjcache("s1", {
        alpha: { ver: 1, seq: SessionSeq(1), val: "a1" },
        beta: { ver: 1, seq: SessionSeq(2), val: "b1" },
        gamma: { ver: 1, seq: SessionSeq(3), val: "g1" },
      });

      const before = checkpointDocOf(dbPath!, "s1");
      await storage.patchProjcache("s1", { beta: { ver: 1, seq: SessionSeq(9), val: "b2" } }, [
        "gamma",
      ]);
      const after = checkpointDocOf(dbPath!, "s1");

      // alpha 没变：那一条原样留在文档里（连 `val` 的 JSON 也是原值）。
      expect(after["alpha"]).toEqual(before["alpha"]);
      // beta 变了：内容改写到位。
      expect(after["beta"]).toMatchObject({ ver: 1, seq: 9, val: "b2" });
      // gamma 消失（`removedKeys` 由合并时删掉，不是「留一行空行」）。
      expect(after["gamma"]).toBeUndefined();
    } finally {
      await dispose();
    }
  });
});

describe("session-rdb projection cache 写回时机", () => {
  // 这条会话在介质上的检查点（键@水位=值，按键排序）：没有记录时是空串。
  const rowsOf = (dbPath: string, id: string): string => {
    return Object.entries(checkpointDocOf(dbPath, id))
      .map(
        ([key, value]) =>
          `${key}@${String(numberOf(recordView(value), "seq"))}=${JSON.stringify(recordView(value)?.["val"])}`,
      )
      .sort()
      .join("|");
  };

  test("投影没有变化时不写库；有变化才有写回（不按事件条数攒批）", async () => {
    const { ctx, dbPath, dispose } = await harness();
    try {
      const id = SessionId("no-change");
      await createSessionOf(ctx, id, { meta: meta("no-change"), seed: threeTurnLog() });
      const live = ctx.sessions.get(id)!;
      await ctx.sessions.flush(live);
      live.append("turn/start", { turn: 4 });

      const settled = await waitFor(() => {
        const rows = rowsOf(dbPath!, "no-change");
        return rows.length > 0 ? rows : undefined;
      });

      // 一条不进任何已注册投影的事件：不该产生写回。
      live.append("request/header", {
        header: { config: { provider: "mock", model: "mock" } },
        reason: "initial",
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(rowsOf(dbPath!, "no-change")).toBe(settled);
    } finally {
      await dispose();
    }
  });
});

describe("session-rdb projection cache replacement", () => {
  test("header-only 读接受 ReadonlySet 形态的 keys（会话列表用它取标题）", async () => {
    // 上游 `session/list` 传给缓存的是 `sessionProjections.summaryKeys()`——一个 `ReadonlySet`。这里之前只按
    // 数组写了 `keys.includes()`，Set 上直接抛 TypeError；list 把那一行整列投影吞掉，侧边栏标题全变"未命名"。
    const { ctx, cache, dispose } = await harness();
    try {
      const id = SessionId("set-keys");
      await createSessionOf(ctx, id, { meta: meta("set-keys") });
      const live = ctx.sessions.get(id)!;
      // 显式改名：没有引用任何 `user/message`（`messageSeqs` 空表，类型就是契约上的 `SessionSeq[]`）。
      const titleMessageSeqs: SessionSeq[] = [];
      const titleEvent = {
        title: "有标题的会话",
        messageSeqs: titleMessageSeqs,
        source: { kind: "fallback" as const },
      };
      live.append(
        "session/title",
        titleEvent,
      );
      await ctx.sessions.flush(live);
      // 标题随写路径一起刷新进镜像（不再有同步直读）。
      await cache.write(live);

      // 不带 title 的选择：不抛，也不补标题。
      const withoutTitle = cache.cachedSnapshot(live.header, new Set(["todos"] as const));
      expect(withoutTitle?.values["title"]).toBeUndefined();

      // 带 title 的选择：从 `t_sessions.f_title` 兜底读出标题。
      const withTitle = cache.cachedSnapshot(live.header, new Set(["title"] as const));
      expect(withTitle?.values["title"]).toBe("有标题的会话");
    } finally {
      await dispose();
    }
  });

  test("checkpoints a newly created session without an explicit write", async () => {
    const { ctx, cache, dispose } = await harness();
    try {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const id = SessionId("created");

      await createSessionOf(ctx, id, {
        meta: meta("created"),
        seed: [
          storedEventOf({
            type: "permission/preset",
            seq: SessionSeq(0),
            time: 1,
            data: { preset: "workspace-write" },
          }),
        ],
      });
      const live = ctx.sessions.get(id)!;
      const snapshot = await waitFor(() => cache.cachedSnapshot(live.header));
      expect(snapshot.values).toHaveProperty("turnOutline");
    } finally {
      await dispose();
    }
  });

  test("advances the checkpoint on turn/end without an explicit write", async () => {
    const { ctx, cache, dispose } = await harness();
    try {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const id = SessionId("turn-end");

      await createSessionOf(ctx, id, { meta: meta("turn-end"), seed: threeTurnLog().slice(0, 6) });
      const turns = await waitFor(() => {
        const value = cachedTurns({ ctx, cache, dispose }, "turn-end");
        return value !== undefined && value.length > 0 ? value : undefined;
      });
      expect(turns).toEqual([1]);
    } finally {
      await dispose();
    }
  });

  test("keeps the host list blank flag correct for a newly created session", async () => {
    const { ctx, cache, dispose } = await harness();
    try {
      // 注册的是**本包那份真定义**（`server/list-metadata.projection.ts` 的同一个对象），
      // 不是在这里另抄一份 stand-in：抄一份就得多一次断言，而且两边会各自漂。
      await ctx.sessionProjections.register(sessionListMetadataDefinition);
      await new Promise((resolve) => setTimeout(resolve, 20));

      const id = SessionId("blank");
      const live = await createSessionOf(ctx, id, {
        meta: meta("blank"),
        seed: [
          storedEventOf({
            type: "permission/preset",
            seq: SessionSeq(0),
            time: 1,
            data: { preset: "workspace-write" },
          }),
        ],
      });

      const blankOf = (): boolean => {
        const snapshot = cache.cachedSnapshot(live.header);
        const metadata = recordView(snapshot?.values["sessionListMetadata"]);
        return metadata?.["blank"] === true;
      };
      await waitFor(() => cache.cachedSnapshot(live.header)?.values["sessionListMetadata"]);
      expect(blankOf()).toBe(true);

      live.append("turn/start", { turn: 1 });
      live.append("turn/end", { turn: 1, reason: { kind: "completed" } });
      await waitFor(() => (blankOf() ? undefined : true));
      expect(blankOf()).toBe(false);
    } finally {
      await dispose();
    }
  });

  test("serves the title column when the checkpoint rows carry no title", async () => {
    const { ctx, cache, dispose } = await harness();
    try {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const id = SessionId("titled");

      await createSessionOf(ctx, id, {
        meta: meta("titled"),
        seed: [
          ...threeTurnLog(),
          storedEventOf({
            type: "session/title",
            seq: SessionSeq(18),
            time: 19,
            data: { title: "直取标题", messageSeqs: [], source: "auto" },
          }),
        ],
      });
      const live = ctx.sessions.get(id)!;
      await ctx.sessions.flush(live);
      await waitFor(() => cache.cachedSnapshot(live.header));

      const withTitle = cache.cachedSnapshot(live.header, ["title"]);
      expect(withTitle?.values["title"]).toBe("直取标题");

      const withoutTitle = cache.cachedSnapshot(live.header, ["turnOutline"]);
      expect(withoutTitle?.values["title"]).toBeUndefined();
    } finally {
      await dispose();
    }
  });

  test("prunes stale snapshots whose watermark predates the stored log", async () => {
    const root = await mkdtemp(join(tmpdir(), "projection-cache-stale-"));
    onTestFinished(() => rm(root, { recursive: true, force: true }));
    const staleCount = (dbPath: string): number => {
      const db = new DatabaseSync(dbPath);
      try {
        return numberOf(
          db.prepare("SELECT COUNT(*) AS c FROM u_session_projcache_sessions").get(),
          "c",
        );
      } finally {
        db.close();
      }
    };

    const first = await harness(root);
    try {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const id = SessionId("stale");
      await createSessionOf(first.ctx, id, { meta: meta("stale"), seed: threeTurnLog() });
      const live = first.ctx.sessions.get(id)!;
      await first.ctx.sessions.flush(live);
      await waitFor(() => first.cache.cachedSnapshot(live.header));
      expect(staleCount(first.dbPath!)).toBeGreaterThan(0);

      // 造陈旧快照：把这份检查点里每一条的水位都压到 -1（「一行都没落过」的哨兵），会话日志却已经在库里。
      const staled = Object.fromEntries(
        Object.entries(checkpointDocOf(first.dbPath!, "stale")).map(([key, value]) => [
          key,
          { ...recordView(value), seq: -1 },
        ]),
      );
      writeCheckpointDoc(first.dbPath!, "stale", staled);
    } finally {
      await first.dispose();
    }

    const second = await harness(root);
    try {
      await waitFor(() => (staleCount(second.dbPath!) === 0 ? true : undefined));
      expect(second.cache.cachedSnapshot(meta("stale"))).toBeUndefined();
    } finally {
      await second.dispose();
    }
  });

  test("serves checkpoints written by the live write path", async () => {
    const { ctx, cache, dispose } = await harness();
    try {
      const id = SessionId("live");
      await createSessionOf(ctx, id, { meta: meta("live"), seed: threeTurnLog() });
      const live = ctx.sessions.get(id)!;
      await ctx.sessions.flush(live);
      await cache.write(live);
      expect(cachedTurns({ ctx, cache, dispose }, "live")).toEqual([1, 2, 3]);
    } finally {
      await dispose();
    }
  });

  test("读镜像而不是回库（介质里的键没了，快照不变）", async () => {
    const { ctx, cache, dbPath, dispose } = await harness();
    try {
      const id = SessionId("live");
      await createSessionOf(ctx, id, { meta: meta("live"), seed: threeTurnLog() });
      const live = ctx.sessions.get(id)!;
      await ctx.sessions.flush(live);
      await cache.write(live);
      expect(cachedTurns({ ctx, cache, dispose }, "live")).toEqual([1, 2, 3]);

      // 介质里那份先读出来，把 `turnOutline` 摘掉再写回：证明「快照不读介质」。
      const before = checkpointDocOf(dbPath!, "live");
      const without = { ...before };
      delete without["turnOutline"];
      writeCheckpointDoc(dbPath!, "live", without);
      // 不再有同步直读：快照只读进程内镜像，介质里的键没了也不会影响它。
      expect(cachedTurns({ ctx, cache, dispose }, "live")).toEqual([1, 2, 3]);
      writeCheckpointDoc(dbPath!, "live", before);
      expect(cachedTurns({ ctx, cache, dispose }, "live")).toEqual([1, 2, 3]);
    } finally {
      await dispose();
    }
  });
});
