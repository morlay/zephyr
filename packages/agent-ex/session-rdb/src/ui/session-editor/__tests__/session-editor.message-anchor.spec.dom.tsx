// **编辑 / 重试的锚点**：消息行 → store → wire，mock 宿主那一端只看请求体。
//
// 判据（票 03）：
//   ① 点「编辑」发出的请求带的是**这条消息**的 seq，不是它所在轮的起点；
//   ② 点「重试」同样带消息的 seq，并把这条消息的内容经 `session/prompt` 投回去；
//   ③ 轮内第二条与轮首消息发出的是**同一个形状**的请求（客户端不再区分轮首与轮内）；
//   ④ 截断成功之后窗口重读一次，失败时不刷新。
//
// **只换传输**（`MockHost` + `MockHostTransport`）：`RemoteDefault` 的分派、客户端行、store 与真实组件都照真跑。
// 断言全部落在 mock 宿主收到的请求体与 DOM 上——切点算得对不对不在这里（那是宿主的活）。
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { SessionController, UiWorkspace } from "@morlay/dsh-conversation/contract";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SessionSeq } from "@morlay/dsh-session/contract";
import type { ChatNodeViewProps } from "@morlay/dsh-conversation/contract";
import {
  ClientConnectionDefault,
  Locale,
  provideClientConnection,
  provideClientRemote,
  provideClientRemoteGroups,
} from "@morlay/zephyr-app/ui";
import { MockHost, MockHostTransport, controlStreams } from "@morlay/zephyr-app/testing";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { SessionEndpointClient } from "@morlay/dsh-session/ui";
import { SessionEditEndpointClient } from "../../session-edit.endpoint.client.ts";
import { SessionEditorStore } from "../session-editor.store.ts";
import { UserMessageNodeView } from "../user-message.view.tsx";
import { NS, zh } from "../locales.ts";
import type { SessionEditorKey } from "../locales.ts";
import { recordView } from "../../shape.ts";

// 一次 wire 调用：`<namespace>/<method>` + 载荷里的命名参数（我们的组第一个形参就是 `request`）。
interface WireCall {
  readonly endpoint: string;
  readonly request: unknown;
}

// 这一行渲染面读的那几格（与组件自己的 `Props` 同源，不另抄一份）。
type ViewProps = ChatNodeViewProps<"user">;
type UserNode = ViewProps["node"];
type TurnOf = Extract<UserNode["location"], { kind: "turn" }>["turn"];

// 这一行不读本轮业务值：接口就这两格，空实现本身是合法的值。
const emptyTurnData: TurnOf["data"] = {
  get: () => undefined,
  source: () => ({ getSnapshot: () => undefined, subscribe: () => () => {} }),
};

// 聊天行自己的文案座（上游 `chat` 字典）：本用例不断言它的内容。
const t: ViewProps["t"] = (key) => key;

// 本包字典（真字典，DOM 上的文案才落得住）。
function editorT(key: SessionEditorKey, params?: Record<string, unknown>): string {
  const template = zh[key];
  if (params === undefined) return template;
  return Object.entries(params).reduce(
    (text, [name, value]) => text.replace("{" + name + "}", String(value)),
    template,
  );
}

const localeStub = {
  register: () => () => {},
  bind: (ns: string) =>
    ns === NS
      ? (key: SessionEditorKey, params?: Record<string, unknown>): string => editorT(key, params)
      : (key: string) => key,
  getSnapshot: () => ({ revision: 0 }),
  subscribe: () => () => {},
};

// 会话目录的替身：只记「窗口重读了哪一段」（`binding(id).session.resync`）。
// 这是本包对上游 `LiveSession` 的唯一读口，判据 ④ 就在它上面。
class SessionsStub {
  readonly resynced: string[] = [];

  binding(sessionId: string): unknown {
    return {
      session: {
        resync: async () => {
          this.resynced.push(sessionId);
        },
      },
    };
  }

  refreshProjections = async (): Promise<void> => {};

  scope = (): unknown => undefined;

  fork = async (): Promise<string> => {
    throw new Error("编辑 / 重试不该再走 fork");
  };
}

class WorkspaceStub {
  openSession(): void {
    throw new Error("编辑 / 重试不该再切会话");
  }

  archiveSession = async (): Promise<void> => {
    throw new Error("编辑 / 重试不该再归档");
  };
}

// mock 宿主那一端的应答：`sessionEdit/rewind` 与 `session/prompt`（重放那一跳）。
interface HostSide {
  readonly calls: WireCall[];
  /** 宿主收到的 `session/prompt` 请求体（按记录读，wire 上就是 JSON）。 */
  readonly prompts: Array<Readonly<Record<string, unknown>>>;
  /** 下一次 `rewind` 的失败码（失败那一档的用例用）；`undefined` 就是成功。 */
  failingCode?: string;
}

function handlerOf(side: HostSide, endpoint: string) {
  return (payload: { readonly args?: unknown }): unknown => {
    const args = payload.args;
    const request =
      typeof args === "object" && args !== null && "request" in args
        ? Reflect.get(args, "request")
        : undefined;
    side.calls.push({ endpoint, request });
    if (endpoint === "sessionEdit/rewind") {
      if (side.failingCode !== undefined) {
        // 宿主失败就是一次带码的抛错（`failureOf` 把它折成 wire 上的失败面）。
        throw Object.assign(new Error("截断被拒"), { code: side.failingCode });
      }
      return { keptLength: 0, softDeletedEvents: 0, softDeletedSessions: [] };
    }
    side.prompts.push(recordView(request) ?? {});
    return { accepted: true };
  };
}

// 一份浏览器半装配：真 `RemoteClient`（只换传输）+ 真客户端行 + 真 store + 记录型目录面。
async function boot(): Promise<{
  store: SessionEditorStore;
  sessions: SessionsStub;
  side: HostSide;
  readonly dispose: () => Promise<void>;
}> {
  const side: HostSide = { calls: [], prompts: [] };
  const host = new MockHost(
    {
      "sessionEdit/rewind": handlerOf(side, "sessionEdit/rewind"),
      "session/prompt": handlerOf(side, "session/prompt"),
    },
    controlStreams,
  );
  const sessions = new SessionsStub();
  const app = await bootstrapApplication({
    providers: [
      ...provideClientConnection(configure(ClientConnectionDefault, { origin: "http://127.0.0.1:1" })),
      ...provideClientRemote(),
      ...provideClientRemoteGroups(),
      { provide: MockHost, useValue: host },
      MockHostTransport,
      // 两组客户端行：`session`（重放的 `session/prompt`）与 `sessionEdit`（就地截断）。
      SessionEndpointClient,
      SessionEditEndpointClient,
      { provide: SessionController, useValue: sessions },
      { provide: UiWorkspace, useValue: new WorkspaceStub() },
      { provide: Locale, useValue: localeStub },
      SessionEditorStore,
    ],
    timeoutMs: 10_000,
  });
  return {
    store: app.get(SessionEditorStore),
    sessions,
    side,
    dispose: () => app.dispose(),
  };
}

// 一条用户消息节点：消息自身 `seq` 与它所在轮的 `turn/start` 的 seq **不同**——
// 谁把锚点换回轮首，这里的断言就红。
function nodeOf(options: { seq: number; turn: number; turnStartSeq: number; text?: string }): UserNode {
  const text = options.text ?? "第一条输入";
  return {
    key: `user:${String(options.seq)}`,
    kind: "user",
    id: `user-${String(options.seq)}`,
    target: "chat",
    anchorSeq: options.seq,
    visibility: "visible",
    location: {
      kind: "turn",
      turn: {
        turn: options.turn,
        status: "closed",
        start: {
          type: "turn/start",
          seq: SessionSeq(options.turnStartSeq),
          time: 0,
          data: { turn: options.turn },
        },
        end: undefined,
        steps: [],
        data: emptyTurnData,
      },
    },
    data: {
      kind: "user",
      seq: SessionSeq(options.seq),
      time: 1,
      content: [{ type: "text", text }],
      source: { kind: "user" },
    },
  };
}

// 渲染一条用户消息行：动作面来自真 store（截断真的会走到 mock 宿主）。
function renderNode(node: UserNode, store: SessionEditorStore, sessionId: string): void {
  const face = store.faceOf(sessionId);
  render(
    <UserMessageNodeView
      node={node}
      renderFactorySlot={() => <span data-testid="user-content" />}
      loadImage={async () => "blob:test"}
      t={t}
      editorT={face.editorT}
      recall={face.recall}
      retry={face.retry}
      lastFailure={face.lastFailure}
    />,
  );
}

// 一次「点编辑 → 撤回并编辑」：等动作收尾（弹窗收掉）再断言。
async function clickEdit(): Promise<void> {
  fireEvent.click(screen.getByLabelText("编辑"));
  fireEvent.click(screen.getByText("撤回并编辑"));
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
}

// 一次「点重试 → 确认重试」。
async function clickRetry(): Promise<void> {
  fireEvent.click(screen.getByLabelText("重试此回合"));
  fireEvent.click(screen.getByText("确认重试"));
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
}

describe("消息行报的是「哪条消息」", { timeout: 10_000 }, () => {
  test("点「编辑」：请求带的是这条消息的 seq（8），不是它所在轮的起点（6）", async () => {
    const { store, side, dispose } = await boot();
    try {
      renderNode(nodeOf({ seq: 8, turn: 2, turnStartSeq: 6 }), store, "s1");
      await clickEdit();

      const rewind = side.calls.filter((call) => call.endpoint === "sessionEdit/rewind");
      expect(rewind).toHaveLength(1);
      expect(rewind[0]?.request).toEqual({ sessionId: "s1", eventSeq: 8 });
    } finally {
      await dispose();
    }
  });

  test("点「重试」：同样带消息的 seq，并把这条消息的内容经 session/prompt 投回同一个会话", async () => {
    const { store, side, dispose } = await boot();
    try {
      renderNode(nodeOf({ seq: 8, turn: 2, turnStartSeq: 6, text: "改一下" }), store, "s1");
      await clickRetry();

      const rewind = side.calls.filter((call) => call.endpoint === "sessionEdit/rewind");
      expect(rewind[0]?.request).toEqual({ sessionId: "s1", eventSeq: 8 });
      expect(side.prompts, "重放一条").toHaveLength(1);
      expect(side.prompts[0]?.["sessionId"], "投回**同一个**会话").toBe("s1");
      expect(side.prompts[0]?.["mode"], "排进队列（上游 prompt 的 queue 形态）").toBe("queue");
      expect(side.prompts[0]?.["content"], "投回去的就是这条消息的内容").toEqual([
        { type: "text", text: "改一下" },
      ]);
      expect(typeof side.prompts[0]?.["requestId"], "每条各铸一个 requestId").toBe("string");
    } finally {
      await dispose();
    }
  });

  test("轮内第二条与轮首消息放出**同一个形状**的请求（客户端不再区分轮首与轮内）", async () => {
    const { store, side, dispose } = await boot();
    try {
      // 轮首：消息就是该轮的第一条（seq 6 = 该轮 turn/start 之后第一条，起点 6）。
      renderNode(nodeOf({ seq: 8, turn: 2, turnStartSeq: 6, text: "轮内第二条" }), store, "s1");
      await clickEdit();
      const midTurn = side.calls.filter((call) => call.endpoint === "sessionEdit/rewind");
      expect(midTurn).toHaveLength(1);

      cleanup();
      renderNode(nodeOf({ seq: 4, turn: 1, turnStartSeq: 3, text: "轮首" }), store, "s1");
      await clickEdit();
      const headTurn = side.calls.filter((call) => call.endpoint === "sessionEdit/rewind");
      expect(headTurn).toHaveLength(2);

      // 形状相同：键集合与取值口径逐字一致，只有 seq 的值不同——没有按轮首 / 轮内分叉的第二份字段。
      const shapeOf = (request: unknown): string[] => Object.keys(recordView(request) ?? {}).sort();
      expect(shapeOf(headTurn[0]?.request)).toEqual(["eventSeq", "sessionId"]);
      expect(shapeOf(headTurn[1]?.request), "轮首与轮内的请求形状一样").toEqual(
        shapeOf(headTurn[0]?.request),
      );
      expect(headTurn[1]?.request).toEqual({ sessionId: "s1", eventSeq: 4 });
    } finally {
      await dispose();
    }
  });

  test("截断成功之后窗口重读一次；失败时不刷新，且码留在行上", async () => {
    const { store, side, sessions, dispose } = await boot();
    try {
      renderNode(nodeOf({ seq: 8, turn: 2, turnStartSeq: 6 }), store, "s1");
      await clickEdit();
      expect(sessions.resynced, "成功：重读这段日志").toEqual(["s1"]);
      expect(screen.queryByRole("alert"), "成功时行上没有提示").toBeNull();

      // 第二档：宿主拒绝（带码），行上出现码，且不刷新。
      sessions.resynced.length = 0;
      side.failingCode = "SESSION_REWIND_IN_PREFIX";
      await clickEdit();
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("SESSION_REWIND_IN_PREFIX");
      expect(sessions.resynced, "失败：不刷新").toEqual([]);
    } finally {
      await dispose();
    }
  });
});
