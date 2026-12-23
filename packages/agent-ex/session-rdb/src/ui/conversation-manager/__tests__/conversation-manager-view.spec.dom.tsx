// 管理页的座位：只占 `/conversations` 一条地址（`main` 的 `conversations` 格，侧栏 nav 行挂它）；
// 会话地址（`/conversations/{id}`）归会话壳，管理页不占它。页面本体按需加载。
//
// 只装本座位、槽位宿主（`provideUi()`）与路由行（`provideRouter()`）：不引上游 client 行。
import { bootstrapApplication, Injectable } from "@morlay/zephyr";
import { onTestFinished } from "vitest";
import { waitFor } from "@testing-library/react";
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

// 页面动作面的替身：只有列表真给（空库），其余不被调用。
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
  loadUsage: async () => {
    throw new Error("[view spec] 本用例不读用量");
  },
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

/** 最小装配：管理页座位 + 槽位宿主（`provideUi()`）+ 路由行（`provideRouter()`）。 */
async function boot(): Promise<Awaited<ReturnType<typeof bootstrapApplication>>> {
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
      ConversationsPage,
      // 路由行的 `onInit` 从座位登记表建地址表：排在页面座位之后。
      ...provideRouter(),
    ],
    timeoutMs: 20_000,
  });
}
