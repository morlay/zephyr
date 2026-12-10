// 浏览器半的门控闭环：编辑 / 重试改成就地截断之后的**入口与顺序**。
//
// 判据（顺序本身是判据）：
//
//   sessionEdit/rewind(atSeq) -> [回填草稿] -> [重放 session/prompt] -> 刷新客户端日志
//
// 三条不许再出现：`sessions.fork`、`uiWorkspace.archiveSession`、`openSession`（不再派生、不再切会话、不再归档）。
// 截断失败**不吞码**：`lastFailure()` 要带出 `SESSION_REWIND_*`，且不继续回填 / 重放 / 刷新。
import { bootstrapApplication } from "@morlay/zephyr";
import { SessionController, UiWorkspace } from "@morlay/dsh-conversation/contract";
import { Locale, RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionEditEndpoint } from "@morlay/session-rdb/endpoint";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { SessionEditorStore } from "../session-editor.store.ts";
import type { MessageContentBlock } from "../session-editor.derive.ts";
import { recordView } from "../../shape.ts";

// 跨面调用序列：只留名字，顺序本身是判据。
const trace: string[] = [];

interface RewindCall {
  readonly sessionId: unknown;
  readonly atSeq: unknown;
}

// 假 `sessionEdit` 面：记下每次 `rewind` 的入参，可以按需失败。
function fakeSessionEdit(options: { failWith?: string } = {}): {
  endpoint: unknown;
  calls: RewindCall[];
} {
  const calls: RewindCall[] = [];
  const endpoint = {
    rewind: async (request: Readonly<Record<string, unknown>>) => {
      calls.push({ sessionId: request["sessionId"], atSeq: request["atSeq"] });
      trace.push(`rewind@${String(request["atSeq"])}`);
      if (options.failWith !== undefined) {
        return { ok: false, error: { code: options.failWith, message: "截断被拒" } };
      }
      return { ok: true, value: { keptLength: Number(request["atSeq"]), softDeletedEvents: 1, softDeletedSessions: [] } };
    },
  };
  return { endpoint, calls };
}

// 假 remote：只剩 `session/prompt`（重放那一跳）。
function fakeRemote(): { remote: unknown; prompts: Array<Readonly<Record<string, unknown>>> } {
  const prompts: Array<Readonly<Record<string, unknown>>> = [];
  const remote = {
    $mount: async () => () => {},
    session: {
      prompt: async (request: Readonly<Record<string, unknown>>) => {
        prompts.push(request);
        trace.push("prompt");
        return { ok: true, value: { accepted: true } };
      },
    },
  };
  return { remote, prompts };
}

// 假会话目录：只用到 `scope(id)` 的输入面（草稿回填落到**同一个**会话）。
function fakeSessions(options: { faceless?: boolean } = {}): {
  sessions: unknown;
  drafts: Array<{ sessionId: string; text: string }>;
} {
  const drafts: Array<{ sessionId: string; text: string }> = [];
  const sessions = {
    fork: async () => {
      trace.push("fork");
      throw new Error("不该再走 fork");
    },
    scope: (id: string) =>
      options.faceless === true
        ? { get: () => undefined }
        : {
            get: (name: string) =>
              name === "conversation"
                ? {
                    input: {
                      for: () => ({
                        setDraft: (text: string) => drafts.push({ sessionId: id, text }),
                      }),
                    },
                  }
                : undefined,
          },
  };
  return { sessions, drafts };
}

const PERSIST = "dsh.conversation.";

// 存进去的是 JSON：解析后按**记录**判（`JSON.parse` 的类型是 `any`，断言会把形状问题藏起来）。
function persisted(sessionId: string): { readonly draft?: unknown } | null {
  const raw = localStorage.getItem(PERSIST + sessionId);
  if (raw === null) return null;
  const record = recordView(JSON.parse(raw) as unknown);
  if (record === undefined) throw new TypeError("持久草稿不是对象");
  return record;
}

const localeStub = {
  register: () => () => {},
  bind: () => () => "",
  getSnapshot: () => ({}),
  subscribe: () => () => {},
};

async function storeWith(parts: {
  readonly remote: unknown;
  readonly sessions: unknown;
  readonly sessionEdit: unknown;
}): Promise<{ store: SessionEditorStore; opened: string[]; archived: string[]; reloaded: string[] }> {
  trace.length = 0;
  const opened: string[] = [];
  const archived: string[] = [];
  const reloaded: string[] = [];
  const app = await bootstrapApplication({
    providers: [
      { provide: RemoteClient, useValue: parts.remote },
      { provide: SessionController, useValue: parts.sessions },
      { provide: SessionEditEndpoint, useValue: parts.sessionEdit },
      {
        provide: UiWorkspace,
        useValue: {
          openSession: (target: unknown) => {
            opened.push(String(target));
            trace.push("open");
          },
          archiveSession: async (target: unknown) => {
            archived.push(String(target));
            trace.push("archive");
          },
          // 截断之后让客户端重读这段日志的口子（真实现里是目录那一层的重读）。
          reloadSession: (target: unknown) => {
            reloaded.push(String(target));
            trace.push("reload");
          },
        },
      },
      { provide: Locale, useValue: localeStub },
      SessionEditorStore,
    ],
  });
  return {
    store: app.get(SessionEditorStore),
    opened,
    archived,
    reloaded,
  };
}

const REPLAY: readonly MessageContentBlock[] = [{ type: "text", text: "改一下" }];

describe("就地截断的入口与顺序", () => {
  test("retry：rewind 一次、atSeq 等于该轮 turn/start 的 seq（不减一），再重放；不派生不归档不切会话", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit();
    const { store, opened, archived, reloaded } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      sessionEdit: edit.endpoint,
    });

    const ok = await store.faceOf("s1").retry(6, REPLAY);

    expect(ok).toBe(true);
    expect(edit.calls, "截断一次").toEqual([{ sessionId: "s1", atSeq: 6 }]);
    expect(remote.prompts.length, "重放一条").toBe(1);
    expect(String(remote.prompts[0]?.["sessionId"]), "重放落在**同一个**会话").toBe("s1");
    expect(opened, "不再切会话").toEqual([]);
    expect(archived, "不再归档").toEqual([]);
    expect(reloaded, "截断后让客户端重读").toEqual(["s1"]);
  });

  test("recall：rewind + 把原文回填到**同一个**会话的输入框，不重放", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit();
    const { store, reloaded } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      sessionEdit: edit.endpoint,
    });

    const ok = await store.faceOf("s1").recall(["第一段", "第二段"], 6);

    expect(ok).toBe(true);
    expect(edit.calls).toEqual([{ sessionId: "s1", atSeq: 6 }]);
    expect(remote.prompts, "撤回不重放").toEqual([]);
    expect(sessions.drafts, "草稿落到同一个会话").toEqual([
      { sessionId: "s1", text: "第一段\n\n第二段" },
    ]);
    expect(reloaded).toEqual(["s1"]);
  });

  test("首轮（turn/start 就是 seq 0）：atSeq 传 0，不是 undefined", async () => {
    const remote = fakeRemote();
    const edit = fakeSessionEdit();
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: fakeSessions().sessions,
      sessionEdit: edit.endpoint,
    });

    await store.faceOf("s1").retry(0, REPLAY);

    expect(edit.calls, "atSeq = 0 对 rewind 是合法值").toEqual([{ sessionId: "s1", atSeq: 0 }]);
  });

  test("截断失败：返回 false、码留在 lastFailure 上，且不回填不重放不刷新", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit({ failWith: "SESSION_REWIND_IN_PREFIX" });
    const { store, reloaded } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      sessionEdit: edit.endpoint,
    });
    const face = store.faceOf("s1");

    const ok = await face.recall(["原文"], 6);

    expect(ok).toBe(false);
    expect(face.lastFailure(), "不吞码").toMatchObject({ code: "SESSION_REWIND_IN_PREFIX" });
    expect(sessions.drafts, "失败就不回填").toEqual([]);
    expect(remote.prompts).toEqual([]);
    expect(reloaded, "失败就不刷新").toEqual([]);
  });

  test("草稿位解析不到时交给它的持久草稿位（不静默跳过）", async () => {
    const remote = fakeRemote();
    const edit = fakeSessionEdit();
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: fakeSessions({ faceless: true }).sessions,
      sessionEdit: edit.endpoint,
    });

    await store.faceOf("s1").recall(["原文"], 6);

    expect(persisted("s1") === null, "确实写了持久草稿位").toBe(false);
  });
});
