// 浏览器半的门控闭环：编辑 / 重试改成就地截断之后的**入口与顺序**。
//
// 判据（顺序本身是判据）：
//
//   POST /sessions/{sessionId}/rewind(eventSeq) -> [回填草稿] -> [重放 session/prompt] -> 刷新客户端日志
//
// 请求体里交的是**这条消息自身的 seq**（路径上的会话 + 体里的 `eventSeq`），不是 `atSeq`（切点由宿主算）：
// 两个动作的请求形状完全一样，区别只在收尾（回填 vs 投递）。
//
// 三条不许再出现：`sessions.fork`、`uiWorkspace.archiveSession`、`openSession`（不再派生、不再切会话、不再归档）。
// 截断失败**不吞码**：`lastFailure()` 要带出 `SESSION_REWIND_*`，且不继续回填 / 重放 / 刷新。
import { bootstrapApplication } from "@morlay/zephyr";
import { SessionController, UiWorkspace } from "@morlay/dsh-conversation/contract";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { ResponseError } from "@morlay/zephyr-app/api";
import { UiConversationClient } from "@morlay/dsh-conversation/contract";
import { BetterSessionApi } from "../../better-session.api.ts";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { vi } from "vitest";
import { SessionEditorStore } from "../session-editor.store.ts";
import { recordView } from "../../shape.ts";
import { Locale } from "@morlay/zephyr-ui/contract";

// 跨面调用序列：只留名字，顺序本身是判据。
const trace: string[] = [];

interface RewindCall {
  readonly sessionId: unknown;
  readonly eventSeq: unknown;
}

// 假 `BetterSessionApi` 的截断面：记下每次 `rewindSession` 的入参（路径上的会话 + 体），可以按需失败，
// 也可以换「被撤回那条消息」的内容。
function fakeSessionEdit(
  options: {
    failWith?: string;
    gate?: Promise<void>;
    retracted?: { readonly text: string; readonly content: readonly unknown[] };
  } = {},
): {
  api: unknown;
  calls: RewindCall[];
  bodies: Array<Readonly<Record<string, unknown>>>;
} {
  const calls: RewindCall[] = [];
  const bodies: Array<Readonly<Record<string, unknown>>> = [];
  const api = {
    rewindSession: async (params: {
      readonly sessionId: string;
      readonly body: Readonly<Record<string, unknown>>;
    }) => {
      bodies.push(params.body);
      calls.push({ sessionId: params.sessionId, eventSeq: params.body["eventSeq"] });
      trace.push(`rewind@${String(params.body["eventSeq"])}`);
      // 在途门控的用例要一个「还没结算」的截断：门在用例手里，解不解决定第一次什么时候生效。
      await options.gate;
      if (options.failWith !== undefined) {
        // `apiClient` 非 2xx 抛 `ResponseError`：域码在错误链第一条（与宿主同一份统一错误体）。
        throw new ResponseError(
          422,
          "Unprocessable Content",
          {},
          {
            code: 422,
            msg: "截断被拒",
            errors: [{ code: options.failWith, message: "截断被拒" }],
          },
        );
      }
      // 宿主交回被撤回那条消息：编辑用它回填、重试用它重放（动作只带消息身份，内容由宿主给）。
      return {
        body: {
          keptLength: 0,
          softDeletedEvents: 1,
          softDeletedSessions: [],
          retracted: options.retracted ?? {
            text: "第一段\n\n第二段",
            content: RETRACTED_CONTENT,
          },
        },
        status: 200,
        headers: {},
      };
    },
  };
  return { api, calls, bodies };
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

// 假会话目录：用到 `scope(id)` 的两个口——输入面（草稿回填 / 草稿附件）与造草稿附件（`createDrafts`）。
function fakeSessions(options: { faceless?: boolean } = {}): {
  sessions: unknown;
  drafts: Array<{ sessionId: string; text: string }>;
  /** 每次 `createDrafts(sessionId, files, uploadImages)` 的入参。 */
  created: Array<{ sessionId: string; files: readonly string[]; uploadImages: boolean }>;
  /** 每次 `addAttachments(ids)` 的入参。 */
  attached: Array<readonly string[]>;
  resynced: string[];
  reprojected: string[];
  prompts: Array<{ content: unknown; mode: unknown }>;
  bound: string[];
} {
  const drafts: Array<{ sessionId: string; text: string }> = [];
  const created: Array<{ sessionId: string; files: readonly string[]; uploadImages: boolean }> = [];
  const attached: Array<readonly string[]> = [];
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
                    // 上游控制器的造草稿口（运行期成员，契约里没有）：图片在这里变成带 id 的草稿附件。
                    createDrafts: (
                      sessionId: string,
                      files: readonly File[],
                      uploadImages: boolean,
                    ) => {
                      created.push({
                        sessionId,
                        files: files.map((file) => file.name),
                        uploadImages,
                      });
                      return files.map((_, index) => ({ id: "draft-" + String(index) }));
                    },
                    input: {
                      for: () => ({
                        setDraft: (text: string) => drafts.push({ sessionId: id, text }),
                        addAttachments: (ids: readonly string[]) => {
                          attached.push(ids);
                          return true;
                        },
                      }),
                    },
                  }
                : undefined,
          },
  };
  return { sessions, drafts, created, attached, resynced, reprojected, prompts, bound };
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
  readonly api: unknown;
  /** 附件读回面（`UiConversation`）；不装时撤回只能回填文本。 */
  readonly images?: unknown;
}): Promise<{ store: SessionEditorStore; opened: string[]; archived: string[] }> {
  trace.length = 0;
  const opened: string[] = [];
  const archived: string[] = [];
  const app = await bootstrapApplication({
    providers: [
      { provide: RemoteClient, useValue: parts.remote },
      { provide: SessionController, useValue: parts.sessions },
      { provide: BetterSessionApi, useValue: parts.api },
      ...(parts.images === undefined
        ? []
        : [{ provide: UiConversationClient, useValue: parts.images }]),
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

const IMAGE_ID = "sha256:" + "a".repeat(64);

// 一条图片附件块（与日志里的形状一致：引用 + 媒体类型）。
function imagePart(): unknown {
  return {
    type: "image",
    attachment: { attachmentId: IMAGE_ID, mediaType: "image/png", bytes: 3, width: 1, height: 1 },
  };
}

// 一条文件附件块：浏览器没有读它的口，撤回只能提示。
function filePart(): unknown {
  return { type: "file", attachment: { attachmentId: IMAGE_ID, name: "a.txt", bytes: 3 } };
}

// 假附件读回面（`UiConversation.imageUrl`）：记录按哪个引用取的，并给一个浏览器能读的 URL。
// 取字节那一步用 `fetch`（真实现给的就是 blob URL），所以这里把全局 `fetch` 换成回同一份字节的桩。
function fakeImages(): { face: unknown; calls: string[] } {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    async () =>
      await Promise.resolve(
        new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })),
      ),
  );
  const face = {
    imageUrl: async (_sessionId: unknown, ref: { readonly attachmentId: string }) => {
      calls.push(ref.attachmentId);
      return "blob:withdrawn-image";
    },
  };
  return { face, calls };
}
const REPLAY: readonly unknown[] = [{ type: "text", text: "改一下" }];
// 替身交回的「被撤回那条消息」的内容（重放走这一份）。
const RETRACTED_CONTENT: readonly unknown[] = REPLAY;

describe("就地截断的入口与顺序", () => {
  test("retry：rewind 一次、交的是这条消息自身的 seq，再重放；不派生不归档不切会话", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit();
    const { store, opened, archived } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      api: edit.api,
    });

    const face = store.faceOf("s1");
    const ok = await face.retry({ eventSeq: 8 });

    expect(ok, JSON.stringify(face.lastFailure())).toBe(true);
    expect(edit.calls, "截断一次").toEqual([{ sessionId: "s1", eventSeq: 8 }]);
    expect(edit.bodies[0], "请求体里没有 atSeq（切点归宿主算；会话身份在路径上）").toEqual({
      eventSeq: 8,
      // 重试要重放内容：宿主拿它把「重放不了」判在**截断之前**（带附件的消息不能先截再抛）。
      replay: true,
    });
    expect(sessions.prompts.length, "重放一条").toBe(1);
    expect([...new Set(sessions.bound)], "重放落在**同一个**会话（binding 只读那一个 id）").toEqual(
      ["s1"],
    );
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
      api: edit.api,
    });

    const ok = await store.faceOf("s1").recall({ eventSeq: 6 });

    expect(ok).toBe(true);
    expect(edit.calls).toEqual([{ sessionId: "s1", eventSeq: 6 }]);
    // 「编辑与重试的请求形状完全一样」：体里只有锚点（会话身份在路径上），没有按轮首 / 轮内分叉的第二份字段。
    expect(Object.keys(edit.bodies[0] ?? {}).sort()).toEqual(["eventSeq"]);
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
      api: edit.api,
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
      api: edit.api,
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

  // 真机事故的形态：带附件的消息点「重试」。宿主把这条判据放在**截断之前**，所以消息一行没动。
  test("重试带附件的消息：宿主在截断之前拒绝，返回 false、不重放不刷新", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit({ failWith: "SESSION_EDITOR_UNREPLAYABLE" });
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      api: edit.api,
    });
    const face = store.faceOf("s1");

    const ok = await face.retry({ eventSeq: 8 });

    expect(ok, "没生效").toBe(false);
    expect(face.lastFailure(), "码原样交出来").toMatchObject({
      code: "SESSION_EDITOR_UNREPLAYABLE",
    });
    expect(sessions.prompts, "不重放").toEqual([]);
    expect(sessions.resynced, "截断没发生，就不用重读日志").toEqual([]);
  });

  // 撤回之后图片要回到输入框：按内容寻址取回字节，再用上游同一条路（createDrafts + addAttachments）挂成草稿附件。
  test("撤回带图片的消息：原文回填，图片重建成草稿附件挂回输入框", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const images = fakeImages();
    const edit = fakeSessionEdit({
      retracted: { text: "看图", content: [{ type: "text", text: "看图" }, imagePart()] },
    });
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      api: edit.api,
      images: images.face,
    });
    const face = store.faceOf("s1");

    const ok = await face.recall({ eventSeq: 8 });

    expect(ok, "撤回本身生效").toBe(true);
    expect(sessions.drafts, "原文照旧回填").toEqual([{ sessionId: "s1", text: "看图" }]);
    expect(images.calls, "按引用取回那张图").toEqual([IMAGE_ID]);
    expect(sessions.created, "交给上游造草稿附件（上传一次，宿主按内容寻址去重）").toEqual([
      { sessionId: "s1", files: ["image.png"], uploadImages: true },
    ]);
    expect(sessions.attached, "挂回输入框的就是造出来的那几个").toEqual([["draft-0"]]);
    expect(face.lastNotice(), "都放回去了就不提示").toBeUndefined();
    expect(sessions.prompts, "编辑不重放").toEqual([]);
  });

  // 文件类附件没有「交给浏览器读」的口：撤回照旧生效，但这件事必须**说出来**（不能静默丢）。
  test("撤回带文件附件的消息：文本回填，文件类附件给一句提示", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const images = fakeImages();
    const edit = fakeSessionEdit({
      retracted: { text: "看这个", content: [{ type: "text", text: "看这个" }, filePart()] },
    });
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      api: edit.api,
      images: images.face,
    });
    const face = store.faceOf("s1");

    const ok = await face.recall({ eventSeq: 8 });

    expect(ok).toBe(true);
    expect(sessions.drafts).toEqual([{ sessionId: "s1", text: "看这个" }]);
    expect(sessions.created, "文件不造假草稿").toEqual([]);
    expect(face.lastNotice(), "文件类附件要提示").toBeDefined();
  });

  // 精简装配里没有附件读回面：不崩、不静默——照旧回填文本，并说清附件没回来。
  test("没有附件读回面时撤回：只回填文本，图片也进不了输入框（给提示）", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit({
      retracted: { text: "看图", content: [{ type: "text", text: "看图" }, imagePart()] },
    });
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      api: edit.api,
    });
    const face = store.faceOf("s1");

    expect(await face.recall({ eventSeq: 8 })).toBe(true);

    expect(sessions.drafts).toEqual([{ sessionId: "s1", text: "看图" }]);
    expect(sessions.created).toEqual([]);
    expect(face.lastNotice(), "附件没回来要提示").toBeDefined();
  });

  // 提示不是残留：下一次动作开始时清空（否则用户一直看到上一条的提示）。
  test("附件提示只属于那一次动作：下一次动作开始时清空", async () => {
    const remote = fakeRemote();
    const sessions = fakeSessions();
    const edit = fakeSessionEdit({ retracted: { text: "看这个", content: [filePart()] } });
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: sessions.sessions,
      api: edit.api,
      images: fakeImages().face,
    });
    const face = store.faceOf("s1");

    await face.recall({ eventSeq: 8 });
    expect(face.lastNotice()).toBeDefined();
    await face.retry({ eventSeq: 8 });

    expect(face.lastNotice(), "下一次动作开始时清空").toBeUndefined();
  });
  test("目录没有 binding 面时重放投不出去：失败的码要说清是「没绑定」，别只说「没生效」", async () => {
    const remote = fakeRemote();
    const edit = fakeSessionEdit();
    const { store } = await storeWith({
      remote: remote.remote,
      // 只有 `scope`：`binding`（重放与重读都靠它）这一版目录没给。
      sessions: { scope: () => undefined },
      api: edit.api,
    });
    const face = store.faceOf("s1");

    const ok = await face.retry({ eventSeq: 6 });

    // 截断已经落定（写口被调用过），失败发生在「重放」这一步——码要指名道姓。
    expect(ok).toBe(false);
    expect(face.lastFailure(), "码指名道姓：没有会话面就没法投递").toMatchObject({
      code: "SESSION_EDITOR_REPLAY_UNAVAILABLE",
    });
    expect(edit.bodies).toHaveLength(1);
  });

  test("草稿位解析不到时交给它的持久草稿位（不静默跳过）", async () => {
    const remote = fakeRemote();
    const edit = fakeSessionEdit();
    const { store } = await storeWith({
      remote: remote.remote,
      sessions: fakeSessions({ faceless: true }).sessions,
      api: edit.api,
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
      api: edit.api,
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
