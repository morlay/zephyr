// 附件引用索引与回收（M8）：写入即索引、删事件连带删、离线回填、按差集回收。
//
// 判据见 `.agents/designs/20261209-附件引用索引与回收.md`：
// 1. 写入即索引（同事件同 id 去重）；2. 删会话后独占的回收、共享的保留；3. 保留期内不删；
// 4. 回填行数 = 实际引用数，且回填完成前回收是空操作；5. 整理后 tmp/ 为空。
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { E, schemaMigrations } from "@morlay/zephyr-rdb";
import { runMigrations } from "@morlay/zephyr-rdb";
import { SessionId } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog, userMessage } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "vitest";
import { createMaintenance } from "../../admin/maintenance.ts";
import { attachmentRefs, sessionEvents } from "../entities/index.ts";
import { backfillAttachmentRefs, countAttachmentRefs } from "../store/attachments.ts";
import { RdbBackendTracker } from "../store/handles.ts";
import { collectOrphanAttachments } from "../store/attachments-gc.ts";
import { sessionMigrations } from "../store/migrations.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

// 一个假的附件 id（`sha256:<64 hex>`）与它在磁盘上的 sha。
function attachmentOf(seed: string): { id: string; sha: string } {
  const sha = createHash("sha256").update(seed).digest("hex");
  return { id: `sha256:${sha}`, sha };
}

const IMAGE = attachmentOf("image-bytes");
const FILE = attachmentOf("file-bytes");
const SHARED = attachmentOf("shared-bytes");
const ORPHAN = attachmentOf("orphan-bytes");

type Part = { readonly kind: "image" | "file"; readonly attachment: { id: string; sha: string } };

// 一条用户消息：文本 part + 附件 part（image / file，形状与上游契约一致）。
function messageWithParts(seq: number, id: string, parts: readonly Part[]): SessionEvent {
  const base = userMessage(seq, id, `text-${String(seq)}`);
  const extra = parts.map((part) =>
    part.kind === "image"
      ? {
          type: "image" as const,
          attachment: {
            attachmentId: part.attachment.id,
            mediaType: "image/png" as const,
            bytes: 10,
            width: 1,
            height: 1,
          },
        }
      : {
          type: "file" as const,
          attachment: { attachmentId: part.attachment.id, name: "a.txt", bytes: 10 },
        },
  );
  // 附件 part 的类型在上游 `@deepseek-ai/dsh-attachment/types`（会话事件那个闭包里没有它），
  // 用例只关心「写进库里的载荷长这样」，所以在这里把形状钉成事件：类型面不参与这条判据。
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 见上：跨包的 part 联合不在会话事件类型里
  return {
    ...base,
    data: { ...base.data, content: [...base.data.content, ...extra] },
  } as SessionEvent;
}

// 一个完整回合，用户消息带附件（其余事件按 `turnLog` 的形状补齐闭合）。
function turnWithParts(
  base: number,
  turnNo: number,
  id: string,
  parts: readonly Part[],
): SessionEvent[] {
  const events: SessionEvent[] = [];
  for (const event of turnLog(base, turnNo)) {
    if (event.type === "user/message") {
      events.push(messageWithParts(event.seq, id, parts));
      continue;
    }
    events.push(event);
  }
  return events;
}

async function appendEvents(
  mounted: MountedRow,
  id: string,
  events: readonly SessionEvent[],
): Promise<void> {
  const handle = await mounted.persistence.create(meta(id));
  try {
    await handle.append(events);
  } finally {
    await handle.close();
  }
}

// 这个会话**日志里那些事件**的索引行（按事件顺序）：引用按事件归属，所以先取桥接行的 event id。
async function refsOf(mounted: MountedRow, id: string): Promise<string[]> {
  const db = mounted.persistence.backend.database;
  const table = attachmentRefs.table(db);
  const links = sessionEvents.table(db);
  const eventIds: string[] = [];
  for await (const row of links
    .select({ id: links.f_event_id })
    .where(E.eq(links.f_session_id, id))
    .orderBy("f_sequence")) {
    eventIds.push(row.id);
  }
  const refs: string[] = [];
  for (const eventId of eventIds) {
    for await (const row of table
      .select({ id: table.f_attachment_id })
      .where(E.eq(table.f_event_id, eventId))) {
      refs.push(row.id);
    }
  }
  return refs;
}

// 造一棵假的附件树：对象 / 文件对象 / alias / tmp，每个文件可以「旧」或「新」。
async function seedDisk(root: string): Promise<{ old: number; fresh: number }> {
  const old = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const fresh = Date.now();
  const put = async (path: string, at: number): Promise<void> => {
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, "x");
    await utimes(path, at / 1000, at / 1000);
  };
  // 图片对象：IMAGE 被引用（旧）、ORPHAN 没人引用（旧）。
  await put(join(root, "objects", IMAGE.sha.slice(0, 2), IMAGE.sha), old);
  await put(join(root, "objects", ORPHAN.sha.slice(0, 2), ORPHAN.sha), old);
  // 文件对象 + alias：FILE 被引用（旧）。
  await put(join(root, "file-objects", FILE.sha.slice(0, 2), FILE.sha), old);
  await put(join(root, "files", FILE.sha.slice(0, 2), FILE.sha, "a.txt"), old);
  // 暂存件：一个旧（残骸）、一个新（写入中）。
  await put(join(root, "tmp", "stale"), old);
  await put(join(root, "tmp", "inflight"), fresh);
  return { old, fresh };
}

describe("附件引用索引", () => {
  test("写入即索引：一条事件一个 image + 一个 file → 2 行；同一事件同一 id 只 1 行", async () => {
    const mounted = await mount();
    try {
      await appendEvents(mounted, "att-1", [
        ...turnWithParts(0, 1, "u1", [
          { kind: "image", attachment: IMAGE },
          { kind: "file", attachment: FILE },
          { kind: "image", attachment: IMAGE },
        ]),
      ]);

      // 同一条事件里的两个 part 谁先谁后不由索引决定：按集合比。
      expect([...(await refsOf(mounted, "att-1"))].sort()).toEqual([IMAGE.id, FILE.id].sort());
      // 没有附件的事件不记行：整段里只有那一条用户消息有引用。
      expect(await countAttachmentRefs(mounted.persistence.backend.database)).toBe(2);
    } finally {
      await mounted.dispose();
    }
  });

  // 这是 A 类缺陷的判据：引用**按事件归属**，删会话不删事件行与桥接行，所以引用必须留着。
  // 旧的「跟着会话一起走」口径会让「删父会话把子会话还在用的图从磁盘删掉」——不可恢复。
  test("删会话：索引行**仍在**（引用按事件归属，事件行没被删）", async () => {
    const mounted = await mount();
    try {
      await appendEvents(mounted, "att-drop", [
        ...turnWithParts(0, 1, "u1", [{ kind: "image", attachment: IMAGE }]),
      ]);
      expect(await refsOf(mounted, "att-drop")).toEqual([IMAGE.id]);

      await mounted.persistence.backend.transaction((tx) =>
        tx.deleteSession(SessionId("att-drop")),
      );

      // 会话行没了，但事件行与桥接行还在（v4 的删除语义），引用当然也还在。
      expect(await countAttachmentRefs(mounted.persistence.backend.database), "引用行保留").toBe(1);
      // 悬空引用清理也不该动它：那个 event id 还有桥接行。
      await mounted.persistence.backend.collectOrphans();
      expect(await countAttachmentRefs(mounted.persistence.backend.database), "不是悬空引用").toBe(
        1,
      );
    } finally {
      await mounted.dispose();
    }
  });
});

describe("附件回填（打开路径迁移）与整理", () => {
  test("回填行数 = 事件里实际引用数；回填前回收是空操作", async () => {
    const root = await mkdtemp(join(tmpdir(), "attachments-backfill-"));
    const dbPath = join(root, "sessions.sqlite");
    const mounted = await mount({ root, config: { type: "sqlite", path: dbPath } });
    try {
      // 三个会话：att-a 引用 IMAGE + SHARED，att-b 引用 SHARED，att-c 没有附件。
      await appendEvents(mounted, "att-a", [
        ...turnWithParts(0, 1, "u1", [
          { kind: "image", attachment: IMAGE },
          { kind: "file", attachment: SHARED },
        ]),
      ]);
      await appendEvents(mounted, "att-b", [
        ...turnWithParts(0, 1, "u1", [{ kind: "image", attachment: SHARED }]),
      ]);
      await appendEvents(mounted, "att-c", turnLog(0, 1));

      const db = mounted.persistence.backend.database;
      // 模拟「老库没有索引」：清空之后回填行数必须等于事件里实际引用数。
      await attachmentRefs.table(db).delete();
      expect(await countAttachmentRefs(db)).toBe(0);

      const disk = join(root, "attachments", "v1");
      const aged = Date.now() - 30 * 24 * 60 * 60 * 1000;
      await seedDisk(disk);
      await utimes(
        join(disk, "objects", ORPHAN.sha.slice(0, 2), ORPHAN.sha),
        aged / 1000,
        aged / 1000,
      );

      // 回填完成前：回收是空操作（门槛是迁移账本里那条回填）。见下一条用例的门槛判据。
      const store = asRdbStore(mounted.persistence);
      expect(await readdir(join(disk, "objects"))).toContain(ORPHAN.sha.slice(0, 2));

      // 模拟「老库第一次打开」：抹掉账本里那一条，再只跑回填。
      await schemaMigrations.table(db).delete();
      const backfillOnly = sessionMigrations().filter(
        (migration) => migration.id === "20261212-attachment-refs-backfill",
      );
      await runMigrations(db, { migrations: backfillOnly });

      // 索引行数 = 事件里实际引用数（att-a 2 条 + att-b 1 条 = 3）。
      expect(await countAttachmentRefs(db), "回填行数 = 实际引用数").toBe(3);
      // 回填是幂等的：再跑一遍不翻倍。
      // 扫描的是「带 attachment 字样的事件行」（2 条），其中一条有两个附件 → 3 条引用。
      expect(await backfillAttachmentRefs(db)).toEqual({ scanned: 2, written: 3 });
      expect(await countAttachmentRefs(db)).toBe(3);

      // 回填之后整理：ORPHAN 被删、陈旧的 tmp 清空、被引用的对象还在。
      // （刚写进去的暂存件会被保留——它的 mtime 在保留期内，那是「正在写」，不是残骸。）
      for (const name of await readdir(join(disk, "tmp"))) {
        await utimes(join(disk, "tmp", name), aged / 1000, aged / 1000);
      }
      const organized = await store.organize();
      expect(organized.orphanAttachments ?? 0).toBeGreaterThan(0);
      expect(await readdir(join(disk, "tmp"))).toEqual([]);
      expect(await readdir(join(disk, "objects"))).toEqual([IMAGE.sha.slice(0, 2)]);
      // 整理之后索引仍在（回收只删对象，不动索引）。
      expect(await countAttachmentRefs(db)).toBeGreaterThanOrEqual(3);
    } finally {
      await mounted.dispose();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("附件回收的门槛", () => {
  test("账本里没有回填记录：回收是空操作；记上之后才开始删", async () => {
    const root = await mkdtemp(join(tmpdir(), "attachments-gate-"));
    const mounted = await mount({
      root,
      config: { type: "sqlite", path: join(root, "sessions.sqlite") },
    });
    try {
      // 打开时回填会记账；这里先抹掉，模拟「老库的账本里没有回填记录」。
      await schemaMigrations.table(mounted.persistence.backend.database).delete();
      const disk = join(root, "attachments", "v1");
      await seedDisk(disk);
      const ops = createMaintenance({
        ready: async () => undefined,
        backend: () => mounted.persistence.backend,
        tracker: new RdbBackendTracker("attachments-gate"),
        // 这条用例不碰 Sessions：给它一个「被读就失败」的替身。
        sessions: () => {
          throw new Error("[attachment-refs test] sessions 不该被读");
        },
        forgetLive: () => undefined,
        drainLiveWrites: async () => [],
        notifyFlushed: () => undefined,
        maintenance: {
          enter: () => undefined,
          leave: () => undefined,
          wait: async () => undefined,
        },
        stopAgent: async () => undefined,
        logger: () => ({ warn: () => undefined, info: () => undefined }),
        attachmentsRoot: () => disk,
        // 保留期 0：磁盘上的一切都「够老」，只看门槛。
        attachmentRetentionMs: () => 0,
        span: async (_name, run) =>
          run({ recording: false, setAttribute: () => undefined, setError: () => undefined }),
      });

      expect(await ops.collectOrphanAttachments(), "没有回填记录 → 不删").toBe(0);
      expect(await readdir(join(disk, "objects"))).toContain(ORPHAN.sha.slice(0, 2));

      // 记上回填那一条（等价于回填迁移跑过），门槛打开。
      await mounted.persistence.backend.database
        .table(schemaMigrations)
        .insert({ f_id: "20261212-attachment-refs-backfill", f_applied_at: Date.now() });
      expect(await ops.collectOrphanAttachments(), "门槛打开后开始删").toBeGreaterThan(0);
    } finally {
      await mounted.dispose();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("附件回收（磁盘差集）", () => {
  test("独占的删、共享的留、保留期内的不动、tmp 只清旧的", async () => {
    const mounted = await mount();
    const root = await mkdtemp(join(tmpdir(), "attachments-gc-"));
    try {
      // 两个会话共享 SHARED；IMAGE 只属于 att-a。
      await appendEvents(mounted, "att-a", [
        ...turnWithParts(0, 1, "u1", [
          { kind: "image", attachment: IMAGE },
          { kind: "image", attachment: SHARED },
        ]),
      ]);
      await appendEvents(mounted, "att-b", [
        ...turnWithParts(0, 1, "u1", [{ kind: "image", attachment: SHARED }]),
      ]);

      const db = mounted.persistence.backend.database;
      const referenced = new Set([IMAGE.id, SHARED.id, FILE.id]);
      const { old, fresh } = await seedDisk(root);

      const report = await collectOrphanAttachments({
        root,
        referenced,
        retentionMs: 7 * 24 * 60 * 60 * 1000,
        now: Date.now(),
      });

      // ORPHAN 是唯一「没人引用且过期」的对象：对象删 1，alias 一个都不删。
      expect(report).toEqual({ objects: 1, aliases: 0, temporary: 1 });
      const objects = await readdir(join(root, "objects"));
      expect(objects, "被引用与保留期内的对象都还在").toEqual([IMAGE.sha.slice(0, 2)]);
      expect(await readdir(join(root, "files", FILE.sha.slice(0, 2), FILE.sha))).toEqual(["a.txt"]);
      expect(await readdir(join(root, "tmp"))).toEqual(["inflight"]);
      void old;
      void fresh;
      void db;
    } finally {
      await mounted.dispose();
      await rm(root, { recursive: true, force: true });
    }
  });
});
