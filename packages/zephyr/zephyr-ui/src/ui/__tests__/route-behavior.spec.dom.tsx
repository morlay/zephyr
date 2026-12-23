// 票 48：路由行为表驱动用例（真 DOM 装配：`provideUi()` + `provideRouter()` + 内存 history，票 54 起不再靠
// `window.history` / `popstate`）。
// 期望值写死字面量；一行一组（深链重装 / 坏编码 / 右栏关与切 / `main` 格可见性 / `/` 空态）。
import type {
  SlotScopeAdapter,
  SlotScopeAdapter as Adapter,
  StandardSourceBinding,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import {
  bootstrapApplication,
  configure,
  inject,
  Injectable,
  type OnDispose,
  type OnInit,
  type ProviderEntry,
} from "@morlay/zephyr";
import type { MemoryHistory } from "history";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { render } from "@testing-library/react";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  LayoutClient,
  PageRoute,
  Router,
  SESSION_SCOPE_NAME,
  Seat,
  SidebarRightClient as SidebarRight,
  SidebarRightSurfaces,
  SidebarRightTabsClient as SidebarRightTabs,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { SettingsSectionViewRow, SidebarRightDefault } from "../index.ts";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 会话格（`conversation` 键）：无当前会话时的空态占位。 */
@Seat(MainSlot, { entry: { entry: "conversation" } })
@PageRoute("/conversations/{id}", { scope: SESSION_SCOPE_NAME, activePanel: "none" })
class ConversationSlotSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return (
      <div data-role="main-conversation" data-empty="true">
        新会话空态
      </div>
    );
  }
}

/** 全局面板（`settings` 键）：`activePanelId` 非 null 时 `main` 渲染它。 */
@Seat(MainSlot, { entry: { entry: "settings" } })
@PageRoute("/settings/{section}")
class SettingsSlotSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return <div data-role="main-settings">设置页</div>;
  }
}

/** 已登记的「视图」条目（用例借设置分节位置当 `conversation.view` 的条目集）。 */
@Seat(SettingsSectionSlot, { entry: { id: "models" } })
class ModelsViewSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return null;
  }
}

/** 会话子视图（`conversation-view` 键）：`view` 走严格校验、`activePanel: "none"`。 */
@Seat(MainSlot, { entry: { entry: "conversation-view" } })
@PageRoute("/conversations/{id}/{view}", {
  slots: [{ position: SettingsSectionSlot, param: "view" }],
  strict: true,
  scope: SESSION_SCOPE_NAME,
  activePanel: "none",
})
class ConversationViewSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return <div data-role="main-conversation-view">子视图</div>;
  }
}

/** 装配期注册右栏 tab 类型（早于路由行的 `applyUrlTo`）。 */
@Injectable()
class TabTypesRow implements OnInit, OnDispose {
  private readonly tabs = inject(SidebarRightTabs);

  private dispose: Array<() => void> = [];

  onInit(): void {
    this.dispose = [
      this.tabs.register({ id: "t-guide", kind: "guide", title: () => "指南" }),
      this.tabs.register({ id: "t-page", kind: "page-a", title: () => "页面 A" }),
      this.tabs.register({
        id: "t-session",
        kind: "session-probe",
        patterns: ["session://**"],
        title: () => "会话",
      }),
    ];
  }

  onDispose(): void {
    for (const dispose of this.dispose.splice(0)) dispose();
  }
}

/** 可切换当前会话键的 `session` adapter。 */
function switchableSession(initial: string | undefined) {
  const listeners = new Set<() => void>();
  const bindingOf = (key: string | undefined): StandardSourceBinding => ({
    key,
    hooks: {},
    keyedHooks: {},
    props: {},
  });
  // 快照必须引用稳定（`useSyncExternalStore` 每次新对象会无限重渲染）：只在 key 变化时换。
  let snapshot = bindingOf(initial);
  const current = {
    getSnapshot: (): StandardSourceBinding => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const adapter: Adapter = { current, bindingSource: () => current };
  return {
    adapter,
    use: (id: string | undefined): void => {
      snapshot = bindingOf(id);
      for (const l of listeners) l();
    },
  };
}

/** 一次装配的结果。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly router: Router;
  readonly layout: LayoutClient;
  readonly right: SidebarRight;
  readonly slots: Slots;
  readonly history: MemoryHistory;
  /** 切当前会话（作用域键变）。 */
  readonly use: (id: string | undefined) => void;
}

/**
 * 装配：UI 链（右栏在屏作用域 `session`）+ 路由行 + 两个 `main` 格 + 右栏 tab 类型 + 可切会话。
 * @param initial - 初始地址（内存 history，模拟刷新 / 深链）。
 * @param sessionKey - 当前会话键（`undefined` = 无当前会话）。
 * @param extra - 额外 providers。
 * @returns 装配与对外面。
 */
async function mountRoute(
  initial: string,
  sessionKey: string | undefined,
  extra: readonly ProviderEntry[] = [],
): Promise<Mounted> {
  const history = memoryHistoryOf(initial);
  const sessions = switchableSession(sessionKey);
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(configure(SidebarRightDefault, { onScreenScope: "session" })),
      RootStandardFallback,
      ConversationSlotSeat,
      ConversationViewSeat,
      SettingsSlotSeat,
      SettingsSectionViewRow,
      ModelsViewSeat,
      TabTypesRow,
      ...extra,
      ...provideMemoryRouter(history),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
    localStorage.clear();
  });
  // `provideAbsentScope` 已装 `session`；这里换成可切的那份。
  const slots = app.get(Slots);
  const adapter: SlotScopeAdapter = sessions.adapter;
  slots.installScope("session", adapter);
  return {
    app,
    router: app.get(Router),
    layout: app.get(LayoutClient),
    right: app.get(SidebarRight),
    slots,
    history,
    use: sessions.use,
  };
}

describe("深链带 `right.*` 四键重装（表驱动，一行一组）", () => {
  const rows: readonly {
    readonly name: string;
    readonly tabs: string;
    readonly expectTab: string | null;
  }[] = [
    {
      name: "c1 会话项 `session://abc`：重建并激活",
      tabs: "session%3A%2F%2Fabc",
      expectTab: "session://abc",
    },
    {
      name: "c2 页面项 `sidebar://guide`：重建并激活",
      tabs: "sidebar%3A%2F%2Fguide",
      expectTab: "sidebar://guide",
    },
    { name: "c3 未知 contentId：忽略（不开 tab）", tabs: "mystery%3A%2F%2Fnope", expectTab: null },
  ];
  for (const row of rows) {
    test(row.name, async () => {
      const { right, app, history } = await mountRoute(
        `/conversations/abc?right.expanded=1&right.mode=push&right.tabs=${row.tabs}&right.active=${row.tabs}`,
        "abc",
      );
      app.get(SidebarRightSurfaces).surfaceOf("abc");
      const sessionId = right.mounted.getSnapshot();
      if (sessionId === undefined) throw new Error("没有在屏会话");
      const tabs = right.tabsIn(sessionId);
      if (row.expectTab === null) {
        expect(
          tabs.some((tab) => tab.contentId === "mystery://nope"),
          "未知 contentId 不开 tab",
        ).toBe(false);
        return;
      }
      expect(
        tabs.map((tab) => tab.contentId),
        "右栏重建了 URL 点名的项",
      ).toContain(row.expectTab);
      expect(history.location.search, "地址里是单次编码的原值").toContain(row.tabs);
      expect(history.location.search, "单次编码（无 %25）").not.toContain("%25");
    });
  }
});

describe("坏百分号编码不打断订阅者", () => {
  test("c5 `?right.tabs=%`：装配不抛、`onChange` 订阅者照常收到通知、已开 tab 不被关", async () => {
    localStorage.setItem(
      "dsh.sidebar-right.v1.abc",
      JSON.stringify({
        bySession: {
          abc: {
            layout: {
              nodes: {
                pane1: {
                  kind: "pane",
                  id: "pane1",
                  host: "dock",
                  tabs: ["tab1"],
                  activeTabId: "tab1",
                },
              },
              tabs: {
                tab1: { id: "tab1", kind: "guide", contentId: "sidebar://guide", title: "指南" },
              },
              rootId: "pane1",
              floats: [],
              activePaneId: "pane1",
              expanded: true,
              mode: "push",
            },
            minted: 1,
          },
        },
      }),
    );
    const { router, right, app, history } = await mountRoute(
      "/conversations/abc?right.expanded=1&right.tabs=%",
      "abc",
    );
    const seen: string[] = [];
    router.onChange(() => {
      seen.push(history.location.pathname);
    });
    router.push("/settings/models");
    expect(seen, "其余订阅者照常收到通知").toEqual(["/settings/models"]);
    app.get(SidebarRightSurfaces).surfaceOf("abc");
    const mountedId = right.mounted.getSnapshot();
    if (mountedId === undefined) throw new Error("没有在屏会话");
    const tabs = right.tabsIn(mountedId);
    expect(
      tabs.map((tab) => tab.contentId),
      "坏编码当没有该键，已开 tab 不被关",
    ).toContain("sidebar://guide");
  });
});

describe("右栏 tab 关闭与切换写回 `right.*`", () => {
  test("b5 开两个 tab 后关掉一个：`right.tabs` 少一项、`right.active` 改指剩下的；切 active：只变 `right.active`", async () => {
    const { right, router, app, history } = await mountRoute("/conversations/abc", "abc");
    app.get(SidebarRightSurfaces).surfaceOf("abc");
    const sessionId = right.mounted.getSnapshot();
    if (sessionId === undefined) throw new Error("没有在屏会话");
    right.openTabIn(sessionId, "guide");
    right.openTabIn(sessionId, "page-a");
    const before = right.tabsIn(sessionId);
    expect(before).toHaveLength(2);
    expect(router.query("right").read("tabs")?.split(",")).toHaveLength(2);

    // 关掉非最后的一个：`right.tabs` 少一项、`right.active` 改指剩下的。
    const first = before[0];
    const second = before[1];
    if (first === undefined || second === undefined) throw new Error("tab 没开出来");
    const lengthBefore = history.index;
    right.close(first.id);
    expect(right.tabsIn(sessionId).map((tab) => tab.contentId)).toEqual([second.contentId]);
    expect(router.query("right").read("tabs")).toBe(second.contentId);
    expect(router.query("right").read("active")).toBe(second.contentId);
    expect(history.index, "写回走 replace，不增后退项").toBe(lengthBefore);

    // 再开一个（新 tab 自动激活）：`right.active` 改指它、`right.tabs` 也跟着多一项。
    right.openTabIn(sessionId, "guide");
    const third = right.tabsIn(sessionId).find((tab) => tab.id !== second.id);
    if (third === undefined) throw new Error("第三个 tab 没开出来");
    expect(router.query("right").read("active"), "新开的那一项被激活").toBe(third.contentId);
    expect(router.query("right").read("tabs")?.split(","), "`right.tabs` 两项").toHaveLength(2);
  });
});

describe("布局结构：`main` 渲染的格随 `activePanelId`", () => {
  test('e6 `/settings/general` 渲染 `settings` 格；`/conversations/abc`（`activePanel: "none"`）渲染会话格', async () => {
    const settings = await mountRoute("/settings/general", "abc");
    expect(settings.layout.panelInfo.getSnapshot().activePanelId).toBe("settings");
    const view = render(<>{settings.slots.renderSlot("root", {})}</>);
    expect(
      view.container.querySelector('[data-role="main-settings"]'),
      "全局面板时 `main` 用那个键",
    ).not.toBeNull();
    view.unmount();
    await settings.app.dispose();

    const session = await mountRoute("/conversations/abc", "abc");
    expect(
      session.layout.panelInfo.getSnapshot().activePanelId,
      "会话页等价于无全局面板",
    ).toBeNull();
    const view2 = render(<>{session.slots.renderSlot("root", {})}</>);
    expect(view2.container.querySelector('[data-role="main-conversation"]')).not.toBeNull();
    view2.unmount();
  });
});

describe("无当前会话时 `/` 的空态 DOM", () => {
  test("a7 停在 `/`：地址不改、`main` 渲染 root 的空态占位", async () => {
    const { layout, slots, history } = await mountRoute("/", undefined);
    expect(history.location.pathname, "无当前会话停在 `/`").toBe("/");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBeNull();
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const empty = view.container.querySelector('[data-role="main-conversation"]');
    expect(empty, "`main` 渲染会话格（新会话空态）").not.toBeNull();
    expect(empty?.textContent).toContain("新会话空态");
    view.unmount();
  });

  test("序列切换：push 子视图 → 切会话回默认视图 → `back` 回到上一条历史（不被 replace 覆盖）", async () => {
    const { router, layout, use, history } = await mountRoute("/conversations/abc", "abc");
    expect(history.location.pathname).toBe("/conversations/abc");

    // 点「轨迹」：`goView` push 到子视图 —— 地址、match 的参数、`activePanelId` 都要对。
    router.push("/conversations/abc/models");
    expect(history.location.pathname, "子视图地址保持（不被 replace 成会话页）").toBe(
      "/conversations/abc/models",
    );
    expect(router.match()?.route.path, "match 是对当前地址的解析").toBe(
      "/conversations/{id}/{view}",
    );
    expect(router.match()?.params, "`view` 不丢（壳的 `viewFromAddress` 拿得到）").toEqual({
      id: "abc",
      view: "models",
    });
    expect(
      layout.panelInfo.getSnapshot().activePanelId,
      "activePanel: none 只影响选中项",
    ).toBeNull();

    // 切左侧另一个会话：保留当前视图段。
    use("xyz");
    expect(history.location.pathname, "切会话回默认视图（无 view 段）").toBe("/conversations/xyz");

    // `back`：回到上一条历史地址（`/conversations/abc` 那条 push 的记录没被 replace 覆盖）。
    history.back();
    expect(history.location.pathname).toBe("/conversations/abc");
  });
});
