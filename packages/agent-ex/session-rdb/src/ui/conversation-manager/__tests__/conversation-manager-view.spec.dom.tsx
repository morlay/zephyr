// 管理页的座位：只占 `/conversations` 一条地址（`main` 的 `conversations` 格，侧栏 nav 行挂它）；
// 会话地址（`/conversations/{id}`）归会话壳，管理页不占它。页面本体按需加载。
//
// 「会话 / 统计」两层视图的真源是地址里的 `?conversations.view`：路由面由 `ConversationsRouterLink` 接上
// （排在座位之后，于是路由行也排在座位之后）。深链、点 tab 写地址、浏览器后退回切都在这一份里钉。
//
// 只装本座位、槽位宿主（`provideUi()`）与路由行（`provideRouter()`）：不引上游 client 行。
import { bootstrapApplication, Injectable } from "@morlay/zephyr";
import { onTestFinished, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { ConfigFormsInMemory } from "@morlay/zephyr-app/ui";
import { provideAbsentScope } from "@morlay/zephyr-ui/testing";
import { MainSlot, RootStandardFallback, provideRouter, provideUi } from "@morlay/zephyr-ui/ui";
import {
  LayoutClient,
  Router,
  SlotRegistrar,
  Slots,
  UiRendererClient,
} from "@morlay/zephyr-ui/contract";
import { ConversationManagerLocales } from "../conversation-manager-locales.contribution.ts";
import type { ConversationManagerFace } from "../conversation-manager.controller.ts";
import { ConversationManagerController } from "../conversation-manager.controller.ts";
import { ConversationManagerPage } from "../conversation-manager-page.tsx";
import {
  ConversationsRouterBox,
  ConversationsRouterLink,
  ConversationsStatsRoute,
} from "../conversation-manager.route.ts";
import { ConversationsPage } from "../conversation-manager.view.tsx";
import { en, zh } from "../locales.ts";

/** 上游 `remote` 服务的最小占位：机制行的 `inject` 名单里点了它的名，这些行不读它。 */
@Injectable({ name: "remote" })
class RemoteStub {}

// 整理报告的替身：本用例只判页面渲染与地址，整理动作不被点。
const EMPTY_REPORT = {
  stoppedAgents: 0,
  orphanSessions: 0,
  orphanEvents: 0,
  rebuiltSessions: 0,
  vacuumed: true,
};

// 用量报告的空替身：深链开统计时页面会真发一次 `loadUsage`（断言它发没发）。
const EMPTY_USAGE = {
  totals: {
    turns: 0,
    steps: 0,
    userInputs: 0,
    toolCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  },
  subagent: {
    turns: 0,
    steps: 0,
    userInputs: 0,
    toolCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  },
  human: {
    turns: 0,
    steps: 0,
    userInputs: 0,
    toolCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  },
  buckets: [],
  sessions: [],
};

// 统计读取的替身（单独拎出来：深链 / 切 tab 要断言它发没发）。
const loadUsageMock = vi.fn(async () => EMPTY_USAGE);

// 页面动作面的替身：只有列表与统计真给（空库），其余不被调用。
const faceStub: ConversationManagerFace = {
  listRows: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }),
  archive: async () => undefined,
  unarchive: async () => undefined,
  remove: async () => undefined,
  bulkDelete: async () => ({ items: [] }),
  exportZip: async () => undefined,
  exportFiltered: async () => ({ items: [] }),
  importZip: async () => "session-new",
  importMany: async () => ({ items: [] }),
  loadUsage: loadUsageMock,
  organize: async () => EMPTY_REPORT,
  vacuum: async () => EMPTY_REPORT,
  libraryStatus: async () => undefined,
};

describe("对话管理页座位：只占 `/conversations`", () => {
  test("装配期只注册 `main` 的 `conversations` 一格（没有会话地址那一格）", async () => {
    const app = await boot();
    onTestFinished(() => app.dispose());
    const entries = app
      .get(SlotRegistrar)
      .positionOf(MainSlot)
      .entries()
      .map((entry) => entry.entry);
    expect(entries).toEqual(["conversations"]);
  });

  test("`/conversations` 命中管理页：选中的 `main` 键就是 `conversations`", async () => {
    const app = await boot();
    onTestFinished(() => app.dispose());
    const router = app.get(Router);
    const activePanel = (): string | null =>
      app.get(LayoutClient).panelInfo.getSnapshot().activePanelId;

    router.push("/conversations");
    expect(router.match()?.route.key).toBe("conversations");
    expect(activePanel()).toBe("conversations");
  });

  test("`/conversations/{id}` 不由管理页占据：没人认这条地址，回落主页", async () => {
    const app = await boot();
    onTestFinished(() => app.dispose());
    const router = app.get(Router);
    const activePanel = (): string | null =>
      app.get(LayoutClient).panelInfo.getSnapshot().activePanelId;

    router.push("/conversations/abc");
    // 管理页只有 `/conversations`：`/conversations/abc` 未命中，路由行 `replace` 到 `/`（root 那一格）。
    expect(router.match()?.route.path).toBe("");
    expect(window.location.pathname).toBe("/");
    expect(activePanel()).toBeNull();
  });

  test("页面 chunk 按需：装配期注册的是加载壳，进入那一格才渲染出页面", async () => {
    const app = await boot();
    onTestFinished(() => app.dispose());

    // 装配期：条目已注册（同步），但注册的不是页面组件——页面 chunk 还没被请求。
    const entry = app
      .get(Slots)
      .entries("main")
      .find((one) => one.options.key === "conversations");
    expect(entry).toBeDefined();
    expect(entry?.component).not.toBe(ConversationManagerPage);

    // 进入那一格才加载页面本体：标题行渲染出来。
    document.body.innerHTML = '<div id="root"></div>';
    const container = document.getElementById("root");
    if (container === null) throw new Error("[view spec] 夹具缺 #root");
    app.get(Router).push("/conversations");
    const unmount = app.get(UiRendererClient).mount(container);
    onTestFinished(() => unmount());
    await waitFor(() => {
      const title = container.querySelector("h1")?.textContent ?? "";
      expect([zh.title, en.title]).toContain(title);
    });
  });
});

/**
 * 页面里当前被选中的 tab 文案（`Tabs` 把选中态落在 `aria-selected` 上）。
 * @param container - 渲染容器。
 * @returns 选中的 tab 文案清单（页面视图那组在最前，统计的维度那组在后）。
 */
function selectedTabsOf(container: HTMLElement): readonly string[] {
  return [...container.querySelectorAll('[role="tab"][aria-selected="true"]')].map(
    (tab) => tab.textContent ?? "",
  );
}

/**
 * 断言页面视图 tab 选中的是 `sessions` 还是 `usage`（字典随装配的语言，中英都接受）。
 * @param container - 渲染容器。
 * @param view - 期望的视图。
 */
function expectViewTab(container: HTMLElement, view: "sessions" | "usage"): void {
  const expected =
    view === "usage"
      ? [zh["view.usage"], en["view.usage"]]
      : [zh["view.sessions"], en["view.sessions"]];
  expect(expected).toContain(selectedTabsOf(container)[0]);
}

/**
 * 挂上管理页并等它的标题落下来（页面 chunk 按需加载后才渲染）。
 * @param app - 装配结果。
 * @returns 渲染容器。
 */
async function mountPage(
  app: Awaited<ReturnType<typeof bootstrapApplication>>,
): Promise<HTMLElement> {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById("root");
  if (container === null) throw new Error("[view spec] 夹具缺 #root");
  const unmount = app.get(UiRendererClient).mount(container);
  onTestFinished(() => unmount());
  await waitFor(() => {
    const title = container.querySelector("h1")?.textContent ?? "";
    expect([zh.title, en.title]).toContain(title);
  });
  return container;
}

describe("对话管理页：两条地址（会话 / 统计）", () => {
  test("路由表：`conversations` 键下挂两条地址（/conversations 与 /conversations/stats），main 条目仍只有一条", async () => {
    const app = await boot();
    onTestFinished(() => app.dispose());
    const registrar = app.get(SlotRegistrar);
    const routes = registrar
      .pageRoutesOf()
      .filter((route) => route.key === "conversations")
      .map((route) => route.path);
    expect(routes).toEqual(["/conversations", "/conversations/stats"]);
    // 两条地址共用一个 `main` 条目（侧栏 nav 行挂的就是这一格）。
    const entries = registrar
      .positionOf(MainSlot)
      .entries()
      .filter((entry) => entry.entry === "conversations");
    expect(entries).toHaveLength(1);
  });

  test("深链 `/conversations/stats` 直接开统计并拉一次用量", async () => {
    const app = await boot();
    onTestFinished(() => app.dispose());
    app.get(Router).push("/conversations/stats");
    const container = await mountPage(app);

    await waitFor(() => {
      expect(loadUsageMock).toHaveBeenCalledWith("day");
    });
    expect(container.querySelector('[data-view="usage"]')).not.toBeNull();
    expectViewTab(container, "usage");
  });

  test("点「统计」push 地址、后退回会话；再前进回统计、点「会话」把地址收回", async () => {
    const app = await boot();
    onTestFinished(() => app.dispose());
    app.get(Router).push("/conversations");
    const container = await mountPage(app);
    expectViewTab(container, "sessions");
    expect(selectedTabsOf(container)).toHaveLength(1);

    // tab 的文案随装配的语言（中英都接受）：按文案挑出那一格再点。
    const tabOf = (view: "sessions" | "usage"): HTMLElement => {
      const labels =
        view === "usage"
          ? [zh["view.usage"], en["view.usage"]]
          : [zh["view.sessions"], en["view.sessions"]];
      const found = screen
        .getAllByRole("tab")
        .find((tab) => labels.includes(tab.textContent ?? ""));
      if (found === undefined) throw new Error(`[view spec] 没有「${view}」那一格 tab`);
      return found;
    };
    const atPath = async (pathname: string, view: "sessions" | "usage"): Promise<void> => {
      await waitFor(() => {
        expect(window.location.pathname).toBe(pathname);
      });
      await waitFor(() => {
        expect(container.querySelector(`[data-view="${view}"]`)).not.toBeNull();
      });
      expectViewTab(container, view);
    };

    fireEvent.click(tabOf("usage"));
    await atPath("/conversations/stats", "usage");

    window.history.back();
    await atPath("/conversations", "sessions");

    window.history.forward();
    await atPath("/conversations/stats", "usage");

    fireEvent.click(tabOf("sessions"));
    await atPath("/conversations", "sessions");

    // 后退回统计（点 tab 是 push：上一个视图留在历史里）。
    window.history.back();
    await atPath("/conversations/stats", "usage");
  });

  test("不在这两条之下的地址不归管理页：`/conversations/stats/extra` 未命中，回落主页", async () => {
    const app = await boot();
    onTestFinished(() => app.dispose());
    app.get(Router).push("/conversations/stats/extra");
    expect(app.get(Router).match()?.route.path).toBe("");
    expect(window.location.pathname).toBe("/");
  });
});

/** 最小装配：管理页座位 + 槽位宿主（`provideUi()`）+ 路由行（`provideRouter()`）。 */
async function boot(): Promise<Awaited<ReturnType<typeof bootstrapApplication>>> {
  // 地址栏从干净的根起（用例之间共享同一个 `window.history`）。
  window.history.replaceState(null, "", "/");
  loadUsageMock.mockClear();
  return await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      RemoteStub,
      ...provideUi(),
      // root 位置的标准源（`useSessions` / `usePanelInfo`）：这套装配没有会话域，用机制包的空兜底行。
      RootStandardFallback,
      // root 渲染会为 `session-maybe` 找作用域 adapter：这套装配没有会话域，挂空的（机制包的现成夹具）。
      ...provideAbsentScope(),
      { provide: ConversationManagerController, useValue: { face: faceStub } },
      ConversationManagerLocales,
      // 路由面的盒子（无依赖）与路由桥（排在座位之后）：座位只把盒子的读口交给页面。
      ConversationsRouterBox,
      ConversationsPage,
      // 统计那条地址（同一个 `main` 键的第二条地址）：一行登记，不是第二个座位。
      ConversationsStatsRoute,
      // 路由行的 `onInit` 从座位登记表建地址表：排在页面座位之后。
      ...provideRouter(),
      ConversationsRouterLink,
    ],
    timeoutMs: 20_000,
  });
}
