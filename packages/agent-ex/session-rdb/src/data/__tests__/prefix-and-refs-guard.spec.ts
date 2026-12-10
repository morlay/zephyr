// 评审报的三条严重缺陷（A/B/C）的判据：附件引用按事件归属、前缀完整性按「父的视图」、误报悬空不再发生。
//
// A：删一个已归档的父会话，不能把**子会话**日志里那些事件的附件引用一起删掉（引用按会话归属时就会）。
// B：父被截断到前缀中间时，子会话的前缀不许「静默变短 + 继承行被删」；整理要拒绝（`SESSION_PREFIX_INCOMPLETE`）。
// C：父自己有 0 行、前缀全在祖父名下时，整理必须跑通并把子会话物化（旧判据会误报悬空）。
import { E } from "@morlay/zephyr-rdb";
import { SessionId, SessionLogOffset, SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog, userMessage } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { sessionEvents, sessions } from "../entities/index.ts";
import { referencedAttachmentIds } from "../store/attachments.ts";
import { readInheritance } from "../store/inheritance.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

const IMAGE = {
  id: "sha256:" + "a".repeat(64),
  sha: "a".repeat(64),
};

// 一条带 image part 的用户消息（附件引用的唯一来源是事件载荷里的 `image` / `file` part）。
// 附件 part 的类型在上游 `@deepseek-ai/dsh-attachment/types`（会话事件的闭包里没有它），所以形状按库里的
// 样子钉（与 `attachment-refs.spec.ts` 同一口径）。
function withImage(seq: number, id: string): SessionEvent {
  const base = userMessage(seq, id, "看图", seq);
  const extra = [{ type: "image" as const, attachment: { attachmentId: IMAGE.id } }];
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 见上：跨包的 part 联合不在会话事件类型里
  return { ...base, data: { ...base.data, content: [...base.data.content, ...extra] } } as SessionEvent;
}

async function seedParentWithImage(mounted: MountedRow, id: string): Promise<void> {
  const handle = await mounted.persistence.create(meta(id));
  try {
    await handle.append([withImage(0, "img-0"), ...turnLog(1, 1)]);
  } finally {
    await handle.close();
  }
}

async function forkChild(
  mounted: MountedRow,
  parentId: string,
  childId: string,
  prefixLength: number,
): Promise<void> {
  const parent = await mounted.persistence.load(SessionId(parentId));
  const prefix = parent.events.slice(0, prefixLength);
  const marker: SessionEvent = {
    type: "session/end-seed",
    seq: SessionSeq(prefixLength),
    time: 1,
    data: { inherited: true },
  };
  const handle = await mounted.persistence.create(
    { ...meta(childId), isSeeded: true },
    {
      inheritedEventCount: SessionLogOffset(prefixLength),
      parentSource: {
        sessionId: SessionId(parentId),
        endSeq: SessionLogOffset(prefixLength),
        events: [...prefix, marker],
      },
    },
  );
  await handle.close();
}

async function archive(mounted: MountedRow, ids: readonly string[]): Promise<void> {
  const table = sessions.table(mounted.persistence.backend.database);
  await table.update({ f_archived_at: 1 }, E.inList(table.f_session_id, [...ids]));
}

describe("A：附件引用按事件归属，删会话不连坐", () => {
  test("fork → 物化 → 删父会话 → 整理：子会话日志里的附件仍算被引用", async () => {
    const mounted = await mount();
    try {
      await seedParentWithImage(mounted, "parent-with-image");
      // 父一共 7 条事件（seq 0..6，第一条带图）：子会话继承整段，再物化——前缀变成子会话自己的桥接行，
      // 事件行不复制。
      await forkChild(mounted, "parent-with-image", "child-uses-image", 7);
      const store = asRdbStore(mounted.persistence);
      await store.organize();
      expect(await readInheritance(mounted.persistence.backend.database, "child-uses-image")).toBeUndefined();

      // 删父会话（只删会话行）：桥接行与事件行都在，引用行也必须还在。
      await archive(mounted, ["parent-with-image"]);
      await store.deleteSession("parent-with-image");
      await store.organize();

      const db = mounted.persistence.backend.database;
      expect(await referencedAttachmentIds(db), "子会话还在用这张图").toContain(IMAGE.id);
    } finally {
      await mounted.dispose();
    }
  });
});

describe("B：父被截断到前缀中间", () => {
  test("整理拒绝（SESSION_PREFIX_INCOMPLETE）且继承行保留，子会话不许静默变短", async () => {
    const mounted = await mount();
    try {
      await seedParentWithImage(mounted, "parent-truncated");
      await forkChild(mounted, "parent-truncated", "child-truncated", 7);
      const db = mounted.persistence.backend.database;
      const store = asRdbStore(mounted.persistence);

      // 绕过写路径把父的尾巴砍掉（模拟撕裂 / 覆盖导入 / 整段重写之后的形状）：子会话的前缀缺一段。
      const links = sessionEvents.table(db);
      await links.delete(
        E.and(
          E.eq(links.f_session_id, "parent-truncated"),
          E.gte(links.f_sequence, 5),
        ),
      );

      await expect(store.organize()).rejects.toMatchObject({
        code: "SESSION_PREFIX_INCOMPLETE",
      });
      // 继承行**必须**还在：它是唯一能恢复的证据（物化会把缺口固化）。
      expect(await readInheritance(db, "child-truncated")).toBeDefined();
    } finally {
      await mounted.dispose();
    }
  });
});

describe("C：父自己 0 行、前缀在祖父名下", () => {
  test("A→B→C，B 的桥接行被清空：整理跑通并把 C 物化，C 的日志逐条不变", async () => {
    const mounted = await mount();
    try {
      await seedParentWithImage(mounted, "grand-a");
      // B 从 A fork（借 A 的 7 条），C 从 B fork 但只借到 seq 6——也就是**全在 A 名下**的那一段。
      await forkChild(mounted, "grand-a", "middle-b", 7);
      await forkChild(mounted, "middle-b", "leaf-c", 7);
      const before = await mounted.persistence.load(SessionId("leaf-c"));
      const db = mounted.persistence.backend.database;

      // 把 B 自己的桥接行清空（真机形状：B 被回退到起点）：B 的前缀全在 A 名下。
      const links = sessionEvents.table(db);
      await links.delete(E.eq(links.f_session_id, "middle-b"));

      const report = await asRdbStore(mounted.persistence).organize();

      expect(report.materializedSessions, "两条继承都物化").toBeGreaterThanOrEqual(2);
      expect((await mounted.persistence.load(SessionId("leaf-c"))).events).toEqual(before.events);
      expect(await readInheritance(db, "leaf-c")).toBeUndefined();
    } finally {
      await mounted.dispose();
    }
  });
});