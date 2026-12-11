// 浏览器半的门控闭环：编辑 / 重试改成就地截断之后的**入口与顺序**。
//
// 判据（顺序本身是判据）：
//
//   sessionEdit/rewind(eventSeq) -> [回填草稿] -> [重放 session/prompt] -> 刷新客户端日志
//
// 请求体里交的是**这条消息自身的 seq**（`{ sessionId, eventSeq }`），不是 `atSeq`（切点由宿主算）：
// 两个动作的请求形状完全一样，区别只在收尾（回填 vs 投递）。
//
// 三条不许再出现：`sessions.fork`、`uiWorkspace.archiveSession`、`openSession`（不再派生、不再切会话、不再归档）。
// 截断失败**不吞码**：`lastFailure()` 要带出 `SESSION_REWIND_*`，且不继续回填 / 重放 / 刷新。
import { bootstrapApplication } from "@morlay/zephyr";
import { SessionController, UiWorkspace } from "@morlay/dsh-conversation/contract";
import { Locale, RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionEditEndpoint } from "@morlay/session-rdb/endpoint";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { SessionEditorStore } from "../session-editor.store.ts";
import type { MessageContentBlock } from "../session-editor.prompt-content.ts";
import { recordView } from "../../shape.ts";

// 跨面调用序列：只留名字，顺序本身是判据。
const trace: string[] = [];

interface RewindCall {
  readonly sessionId: unknown;
  readonly eventSeq: unknown;
}

// 假 `sessionEdit` 面：记下每次 `rewind` 的入参，可以按需失败。
function fakeSessionEdit(options: { failWith?: string; gate?: Promise<void> } = {}): {
  endpoint: unknown;
  calls: RewindCall[];
  bodies: Array<Readonly<Record<string, unknown>>>;
} {
  const calls: RewindCall[] = [];
  const bodies: Array<Readonly<Record<string, unknown>>> = [];
  const endpoint = {
    rewind: async (request: Readonly<Record<string, unknown>>) => {
      bodies.push(request);
      calls.push({ sessionId: request["sessionId"], eventSeq: request["eventSeq"] });
      trace.push(`rewind@${String(request["eventSeq"])}`);
      // 在途门控的用例要一个「还没结算」的截断：门在用例手里，解不解决定第一次什么时候生效。
      await options.gate;
      if (options.failWith !== undefined) {
        return { ok: false, error: { code: options.failWith, message: "截断被拒" } };
      }
      // 宿主交回被撤回那条消息：编辑用它回填、重试用它重放（动作只带消息身份，内容由宿主给）。
      return {
        ok: true,
        value: {
          keptLength: 0,
          softDeletedEvents: 1,
          softDeletedSessions: [],
          retracted: { text: "第一段\n\n第二段", content: RETRACTED_CONTENT },
        },
      };
    },
  };
  return { endpoint, calls, bodies };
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
  resynced: string[];
  reprojected: string[];
  prompts: Array<{ content: unknown; mode: unknown }>;
  bound: string[];
} {
  const drafts: Array<{ sessionId: string; text: string }> = [];
  const resynced: string[] = [];
  const reprojected: string[] = [];
  const prompts: Array<{ content: unknown; mode: unknown }> = [];
  const bound: string[] = [];
  const sessions = {
    // 生产里真正的两个重读口（契约是 `@Remote` 面，这两个是客户端面，所以用例也按记录给）：
    // `binding(id).session` 是上游 `LiveSession`，`resync()` 清掉旧窗口重读日志；`refreshProjections` 重拉投影。
    // 重放走**上游会话对象自己的投递口**（`ISession.prompt`）：dsh 原版里也只有这一份。
    binding: (id: string) => {
      bound.push(id);
      return {
        session: {
          resync: async () => {
            resynced.push(id);
            trace.push("resync");
          },
          prompt: async (content: unknown, mode: unknown) => {
            prompts.push({ content, mode });
            trace.push("prompt");
            return { ok: true, value: { accepted: true } };
          },
        },
      };
    },
    refreshProjections: async (id: string) => {
      reprojected.push(id);
      trace.push("projections");
    },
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
  return { sessions, drafts, resynced, reprojected, prompts, bound };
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
}): Promise<{ store: SessionEditorStore; opened: string[]; archived: string[] }> {
  trace.length = 0;
  const opened: string[] = [];
  const archived: string[] = [];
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

        },
      },
      { provide: Locale, useValue: localeStub },
      SessionEditorStore,
    ],
  });
  return { store: app.get(SessionEditorStore), opened, archived };
}

const REPLAY: readonly MessageContentBlock[] = [{ type: "text", text: "改一下" }];
// 替身交回的「被撤回那条消息」的内容（重放走这一份）。
const RETRACTED_CONTENT: readonly MessageContentBlock[] = REPLAY;

describe("就地截断的入口与顺序", () => {
  test("retry：rewind 一次、交的是这条消息自身的 seq，再重放；不派生不归档不切会话", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit();
    const { store, opened, archived } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      sessionEdit: edit.endpoint,
    });

    const face = store.faceOf("s1");
    const ok = await face.retry({ eventSeq: 8 });

    expect(ok, JSON.stringify(face.lastFailure())).toBe(true);
    expect(edit.calls, "截断一次").toEqual([{ sessionId: "s1", eventSeq: 8 }]);
    expect(edit.bodies[0], "请求体里没有 atSeq（切点归宿主算）").toEqual({
      sessionId: "s1",
      eventSeq: 8,
    });
    expect(sessions.prompts.length, "重放一条").toBe(1);
    expect([...new Set(sessions.bound)], "重放落在**同一个**会话（binding 只读那一个 id）").toEqual(["s1"]);
    expect(opened, "不再切会话").toEqual([]);
    expect(archived, "不再归档").toEqual([]);
    expect(sessions.resynced, "截断后让客户端重读这段日志（LiveSession.resync）").toEqual(["s1"]);
  });

  test("recall：与 retry **同一份请求形状**（只有 eventSeq），再把原文回填到同一个会话的输入框，不重放", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit();
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      sessionEdit: edit.endpoint,
    });

    const ok = await store.faceOf("s1").recall({ eventSeq: 6 });

    expect(ok).toBe(true);
    expect(edit.calls).toEqual([{ sessionId: "s1", eventSeq: 6 }]);
    // 「编辑与重试的请求形状完全一样」：键集合逐字相等，没有按轮首 / 轮内分叉的第二份字段。
    expect(Object.keys(edit.bodies[0] ?? {}).sort()).toEqual(["eventSeq", "sessionId"]);
    expect(sessions.prompts, "撤回不重放").toEqual([]);
    expect(sessions.drafts, "草稿落到同一个会话").toEqual([
      { sessionId: "s1", text: "第一段\n\n第二段" },
    ]);
    expect(sessions.resynced, "截断后重读这段日志（LiveSession.resync）").toEqual(["s1"]);
    expect(sessions.reprojected, "投影也重拉（软删之后 inbox 那一面要跟上）").toEqual(["s1"]);
  });

  test("seq 0 的消息照原样交上去（不是 undefined：`undefined` 在 wire 上是另一种形态）", async () => {
    const remote = fakeRemote();
    const edit = fakeSessionEdit();
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: fakeSessions().sessions,
      sessionEdit: edit.endpoint,
    });

    await store.faceOf("s1").retry({ eventSeq: 0 });

    expect(edit.calls).toEqual([{ sessionId: "s1", eventSeq: 0 }]);
  });

  test("截断失败：返回 false、码留在 lastFailure 上，且不回填不重放不刷新", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit({ failWith: "SESSION_REWIND_IN_PREFIX" });
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      sessionEdit: edit.endpoint,
    });
    const face = store.faceOf("s1");

    const ok = await face.recall({ eventSeq: 6 });

    expect(ok).toBe(false);
    expect(face.lastFailure(), "不吞码").toMatchObject({ code: "SESSION_REWIND_IN_PREFIX" });
    expect(sessions.drafts, "失败就不回填").toEqual([]);
    expect(sessions.prompts).toEqual([]);
    expect(sessions.resynced, "失败就不刷新").toEqual([]);
    expect(sessions.reprojected, "失败就不重拉投影").toEqual([]);
  });

  test("目录没有 binding 面时重放投不出去：失败的码要说清是「没绑定」，别只说「没生效」", async () => {
    const remote = fakeRemote();
    const edit = fakeSessionEdit();
    const { store } = await storeWith({
      remote: remote.remote,
      // 只有 `scope`：`binding`（重放与重读都靠它）这一版目录没给。
      sessions: { scope: () => undefined },
      sessionEdit: edit.endpoint,
    });
    const face = store.faceOf("s1");

    const ok = await face.retry({ eventSeq: 6 });

    // 截断已经落定（写口被调用过），失败发生在「重放」这一步——码要指名道姓。
    expect(ok).toBe(false);
    expect(face.lastFailure(), "码指名道姓：没有会话面就没法投递").toMatchObject({
      code: "SESSION_REWIND_REPLAY_UNAVAILABLE",
    });
    expect(edit.bodies).toHaveLength(1);
  });

  test("草稿位解析不到时交给它的持久草稿位（不静默跳过）", async () => {
    const remote = fakeRemote();
    const edit = fakeSessionEdit();
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: fakeSessions({ faceless: true }).sessions,
      sessionEdit: edit.endpoint,
    });

    await store.faceOf("s1").recall({ eventSeq: 6 });

    expect(persisted("s1") === null, "确实写了持久草稿位").toBe(false);
  });

  // 判据：一次动作在途时不能发第二次——截断与重放是一对，第二次会在已经截过的日志上再截一遍。
  test("在途门控：动作没结算之前再点一次，不发第二个请求", async () => {
    const gate = Promise.withResolvers<void>();
    const edit = fakeSessionEdit({ gate: gate.promise });
    const { store } = await storeWith({
      remote: fakeRemote().remote,
      sessions: fakeSessions().sessions,
      sessionEdit: edit.endpoint,
    });
    const face = store.faceOf("s1");

    const firstRun = face.retry({ eventSeq: 8 });
    const secondOk = await face.recall({ eventSeq: 8 });
    gate.resolve();

    expect(secondOk, "在途时第二次直接不生效").toBe(false);
    expect(edit.calls, "只发出一次截断").toEqual([{ sessionId: "s1", eventSeq: 8 }]);
    expect(await firstRun, "第一次照旧生效").toBe(true);
  });
});
