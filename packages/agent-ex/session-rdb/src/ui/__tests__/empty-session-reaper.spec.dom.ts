// 空会话的回收闭环：**新建 → 什么都不做 → 切走**删，别的都不删。
//
// 判据的四条，前三条各自先红（它们是「删多了」的那一侧，删多了就是丢用户的东西）：
//
// 1. 新建空会话切走 -> `DELETE /sessions/{sessionId}`（经 `BetterSessionApi`）恰好一次；
// 2. 写了草稿切走 -> 一个请求都不发；
// 3. 打开**有回合**的老会话切走 -> 一个请求都不发（不是「发了被拒」：`blank` 已经挡住了）；
// 4. 发出去但还没落成 `turn/start` -> 不发（这一条防的是「发完立刻切走，消息被吞」）。
//
// 服务端才是权威（未归档 + 有回合一律拒删），所以这一层判宽了不毁数据；但「判宽了要付出什么」也要钉住：
// 宿主回 `SESSION_LIVE` 时重试一次，回 `SESSION_NOT_ARCHIVED` 时**不**重试（那是结论，不是时序）。
import { bootstrapApplication } from "@morlay/zephyr";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { ResponseError } from "@morlay/zephyr-app/api";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { vi } from "vitest";
import { EmptySessionReaper } from "../empty-session-reaper.ts";
import { BetterSessionApi } from "../better-session.api.ts";

// 目录行：本用例只关心判据用到的两格（`blank` 与谁拿着主视图）。
interface Row {
  readonly blank: boolean;
  readonly retainedBy: Readonly<Record<string, number>>;
}

interface CatalogState {
  readonly ids: readonly string[];
  readonly byId: Readonly<Record<string, Row>>;
}

const held = (blank: boolean): Row => ({ blank, retainedBy: { mainView: 1 } });
const left = (blank: boolean): Row => ({ blank, retainedBy: {} });

// 假目录：`subscribe` 要真能叫到监听器（判据全靠「快照变了」这一拍）。
function fakeCatalog(initial: CatalogState): {
  list: { getSnapshot(): CatalogState; subscribe(listener: () => void): () => void };
  publish(next: CatalogState): void;
  listeners(): number;
} {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    list: {
      getSnapshot: () => state,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    publish: (next: CatalogState): void => {
      state = next;
      for (const listener of listeners) listener();
    },
    listeners: () => listeners.size,
  };
}

// 会话快照里判「有没有已经发出去的东西」的几格（`SessionSnapshot` 的 running / promptAttempted /
// awaitingFirstTurn 与 `inbox.hasUnsettled`）。
interface SnapshotState {
  readonly running?: boolean;
  readonly promptAttempted?: boolean;
  readonly awaitingFirstTurn?: boolean;
  readonly inbox?: { readonly hasUnsettled?: boolean };
}

function fakeSessions(
  catalog: ReturnType<typeof fakeCatalog>,
  snapshots: Readonly<Record<string, SnapshotState>> = {},
): unknown {
  return {
    list: catalog.list,
    binding: (id: string) => {
      const snapshot = snapshots[id];
      return snapshot === undefined ? undefined : { session: { getSnapshot: () => snapshot } };
    },
  };
}

// 一次的删除请求：端点收的就是 `{ sessionId }`。
interface DeleteCall {
  readonly sessionId: string;
}

// 宿主的应答序列（最后一个一直用到结束）：缺省是「删掉了」；给了域码就按 `apiClient` 的失败形态抛。
function fakeApi(codes: readonly string[] = []): {
  face: { deleteSession(params: DeleteCall): Promise<unknown> };
  calls: DeleteCall[];
} {
  const calls: DeleteCall[] = [];
  const face = {
    deleteSession: async (params: DeleteCall): Promise<unknown> => {
      calls.push(params);
      const code = codes[Math.min(calls.length - 1, codes.length - 1)];
      if (code === undefined)
        return { body: { deleted: params.sessionId }, status: 200, headers: {} };
      throw new ResponseError(
        409,
        "Conflict",
        {},
        { code: 409, msg: code, errors: [{ code, message: code }] },
      );
    },
  };
  return { face, calls };
}

// 持久草稿位（`readConversationDraft` 的读法）：判据只认「写没写过」。
const DRAFT_KEY = "dsh.conversation.";

// 起手那一拍：`onInit` 的 reconcile 在 bootstrap 里就跑完了，所以「初始状态」要由本用例给。
async function reapWith(
  initial: CatalogState,
  options: {
    snapshots?: Readonly<Record<string, SnapshotState>>;
    codes?: readonly string[];
    /** 起手之前先写到这一格草稿位（判据要的「用户写过东西」）。 */
    draft?: { readonly sessionId: string; readonly text: string };
  } = {},
): Promise<{
  reaper: EmptySessionReaper;
  catalog: ReturnType<typeof fakeCatalog>;
  calls: DeleteCall[];
  dispose: () => Promise<void>;
}> {
  // 每个用例各起一份：本地存储在同一份 jsdom 里是共享的，草稿位跨用例漏过去就会让「该删的那条」不删。
  localStorage.clear();
  if (options.draft !== undefined) {
    const { sessionId, text } = options.draft;
    localStorage.setItem(
      DRAFT_KEY + sessionId,
      JSON.stringify({ draft: text, view: null, viewRequest: null }),
    );
  }
  const catalog = fakeCatalog(initial);
  const admin = fakeApi(options.codes);
  const app = await bootstrapApplication({
    providers: [
      { provide: SessionController, useValue: fakeSessions(catalog, options.snapshots) },
      { provide: BetterSessionApi, useValue: admin.face },
      EmptySessionReaper,
    ],
    timeoutMs: 8_000,
  });
  return {
    reaper: app.get(EmptySessionReaper),
    catalog,
    calls: admin.calls,
    dispose: () => app.dispose(),
  };
}

// 让「起手 -> 换人 -> 收掉」这条异步链跑完：收尾是 fire-and-forget，判据要等它落。
const settle = async (): Promise<void> => {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
};

describe("空会话的回收", () => {
  test("新建之后什么都没做、切到另一个会话：删它，恰好一次", async () => {
    const { catalog, calls, dispose, reaper } = await reapWith({
      ids: ["s1"],
      byId: { s1: held(true) },
    });
    try {
      expect(reaper, "onInit 跑完之后装配里应当有它").toBeInstanceOf(EmptySessionReaper);
      catalog.publish({ ids: ["s2", "s1"], byId: { s1: left(true), s2: held(true) } });
      await settle();
      expect(calls).toEqual([{ sessionId: "s1" }]);
    } finally {
      await dispose();
    }
  });

  test("写了草稿再切走：一个请求都不发（草稿只在浏览器里，宿主看不见）", async () => {
    const { catalog, calls, dispose } = await reapWith(
      { ids: ["s1"], byId: { s1: held(true) } },
      { draft: { sessionId: "s1", text: "半句话" } },
    );
    try {
      catalog.publish({ ids: ["s2", "s1"], byId: { s1: left(true), s2: held(true) } });
      await settle();
      expect(calls).toEqual([]);
    } finally {
      await dispose();
    }
  });

  test("打开一个有回合的老会话再切走：一个请求都不发（`blank` 挡住，不是发了被拒）", async () => {
    const { catalog, calls, dispose } = await reapWith({ ids: ["s1"], byId: { s1: held(false) } });
    try {
      catalog.publish({ ids: ["s2", "s1"], byId: { s1: left(false), s2: held(true) } });
      await settle();
      expect(calls).toEqual([]);
    } finally {
      await dispose();
    }
  });

  test("发出去了但还没落成 turn/start：不发（这一拍删了就是把消息吞掉）", async () => {
    const { catalog, calls, dispose } = await reapWith(
      { ids: ["s1"], byId: { s1: held(true) } },
      { snapshots: { s1: { promptAttempted: true, awaitingFirstTurn: true } } },
    );
    try {
      catalog.publish({ ids: ["s2", "s1"], byId: { s1: left(true), s2: held(true) } });
      await settle();
      expect(calls).toEqual([]);
    } finally {
      await dispose();
    }
  });

  test("收件箱里还有未处理输入（`inbox.hasUnsettled`）：不发", async () => {
    const { catalog, calls, dispose } = await reapWith(
      { ids: ["s1"], byId: { s1: held(true) } },
      { snapshots: { s1: { inbox: { hasUnsettled: true } } } },
    );
    try {
      catalog.publish({ ids: ["s2", "s1"], byId: { s1: left(true), s2: held(true) } });
      await settle();
      expect(calls).toEqual([]);
    } finally {
      await dispose();
    }
  });

  test("主视图被清空（归档 / 切工作区）不算切走：不发", async () => {
    const { catalog, calls, dispose } = await reapWith({ ids: ["s1"], byId: { s1: held(true) } });
    try {
      catalog.publish({ ids: ["s1"], byId: { s1: left(true) } });
      await settle();
      expect(calls).toEqual([]);
    } finally {
      await dispose();
    }
  });

  test("宿主说「这个会话还活着」就隔一会再来（客户端释放引用与宿主关句柄之间有一个往返）", async () => {
    const { catalog, calls, dispose } = await reapWith(
      { ids: ["s1"], byId: { s1: held(true) } },
      { codes: ["SESSION_LIVE"] },
    );
    try {
      catalog.publish({ ids: ["s2", "s1"], byId: { s1: left(true), s2: held(true) } });
      await vi.waitFor(
        () => {
          expect(calls).toHaveLength(2);
        },
        { timeout: 3_000 },
      );
      expect(calls.every((call) => call.sessionId === "s1")).toBe(true);
    } finally {
      await dispose();
    }
  });

  test("宿主说「未归档」是结论不是时序：只发一次，不重试", async () => {
    const { catalog, calls, dispose } = await reapWith(
      { ids: ["s1"], byId: { s1: held(true) } },
      { codes: ["SESSION_NOT_ARCHIVED"] },
    );
    try {
      catalog.publish({ ids: ["s2", "s1"], byId: { s1: left(true), s2: held(true) } });
      await settle();
      expect(calls).toHaveLength(1);
    } finally {
      await dispose();
    }
  });

  test("卸载之后不再看目录（订阅随本行一起撤掉）", async () => {
    const { catalog, calls, dispose } = await reapWith({ ids: ["s1"], byId: { s1: held(true) } });
    await dispose();
    expect(catalog.listeners()).toBe(0);
    catalog.publish({ ids: ["s2", "s1"], byId: { s1: left(true), s2: held(true) } });
    await settle();
    expect(calls).toEqual([]);
  });
});
