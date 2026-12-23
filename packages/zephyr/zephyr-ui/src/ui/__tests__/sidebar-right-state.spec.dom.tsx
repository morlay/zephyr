// 判据（票 09）：右栏的每会话布局（展开、呈现、打开的 tab、激活 tab）进地址的 `right.*`；
// URL 带 `right.*` 时以 URL 为准（URL > 持久化 > 默认），URL 不带时回填该会话 `dsh.sidebar-right.v1.<sid>`；
// 变更写回地址（`replace`）；关掉最后一个 tab 后该会话的 `right.*` 键清掉；跨会话独立。
// 地址驱动是内存 history（票 54：不靠 `window.history` / `popstate`）。
import type { HostObservable } from "@deepseek-ai/dsh-client-ui-slots/client";
import {
  bootstrapApplication,
  configure,
  inject,
  Injectable,
  type OnDispose,
  type OnInit,
} from "@morlay/zephyr";
import type { MemoryHistory } from "history";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { onTestFinished } from "vitest";
import {
  Router,
  SidebarRightClient as SidebarRight,
  SidebarRightSurfaces,
  SidebarRightTabsClient as SidebarRightTabs,
  SlotsClient as Slots,
  type SlotScopeAdapter,
  type StandardSourceBinding,
} from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { SidebarRightDefault } from "../sidebar-right.service.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 在屏会话的可切换 adapter（用例自己驱动切换）。 */
interface SessionSwitch {
  readonly adapter: SlotScopeAdapter;
  use(id: string): void;
}

/**
 * 造一个可切换的在屏会话 adapter。
 * @returns adapter 与切换函数。
 */
function sessionSwitch(): SessionSwitch {
  let key = "s1";
  const listeners = new Set<() => void>();
  const source: HostObservable<StandardSourceBinding> = {
    getSnapshot: () => ({ key, hooks: {}, keyedHooks: {}, props: {} }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    adapter: { current: source, bindingSource: () => source },
    use: (id: string) => {
      key = id;
      for (const listener of listeners) listener();
    },
  };
}

/**
 * 该会话的持久化布局（`dsh.sidebar-right.v1.s1` 的值形状）。
 * @param options - 展不展开、呈现模式、有没有一个引导 tab。
 * @returns 持久化的值。
 */
function persistedLayout(options: { expanded: boolean; mode: string; tabs: boolean }): unknown {
  const nodes = options.tabs
    ? { pane1: { kind: "pane", id: "pane1", host: "dock", tabs: ["tab1"], activeTabId: "tab1" } }
    : { pane1: { kind: "pane", id: "pane1", host: "dock", tabs: [] } };
  const tabs = options.tabs
    ? { tab1: { id: "tab1", kind: "guide", contentId: "sidebar://guide", title: "指南" } }
    : {};
  return {
    bySession: {
      s1: {
        layout: {
          nodes,
          tabs,
          rootId: "pane1",
          floats: [],
          activePaneId: "pane1",
          expanded: options.expanded,
          mode: options.mode,
        },
        minted: 1,
      },
    },
  };
}

/**
 * 一个 tab 在 URL 里的身份：它的内容身份编码过（`right.tabs` / `right.active` 记的是内容身份，不是 minted id）。
 * @param tab - 那个 tab 的记录。
 * @returns 编码后的内容身份；没给 tab 时是 `undefined`。
 */
function contentOf(tab: { readonly contentId: string } | undefined): string | undefined {
  return tab?.contentId;
}

/** 一次装配的结果。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly router: Router;
  readonly sessions: SessionSwitch;
  readonly history: MemoryHistory;
}

/**
 * 装配期注册右栏 tab 类型（页面类型 + `session://` 资源类型）：注册要早于路由行的 `applyUrlTo`
 * （深链恢复 tab 时按注册表认领）。
 */
@Injectable()
class TabTypesRow implements OnInit, OnDispose {
  private readonly tabs = inject(SidebarRightTabs);

  private dispose: Array<() => void> = [];

  onInit(): void {
    this.dispose = [
      this.tabs.register({ id: "test-guide", kind: "guide", title: () => "指南" }),
      this.tabs.register({ id: "test-page", kind: "page-a", title: () => "页面 A" }),
      this.tabs.register({ id: "test-page-b", kind: "page-b", title: () => "页面 B" }),
      this.tabs.register({
        id: "test-session",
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

/**
 * 装配：UI 链（右栏以 `session` 作用域报在屏）+ 路由行 + 在屏会话 adapter + 两个 tab 类型。
 * @param initial - 初始地址（内存 history 驱动，模拟刷新 / 深链）。
 * @returns 装配、`Router`、会话切换器与内存 history。
 */
async function mountApp(initial: string = "/"): Promise<Mounted> {
  const history = memoryHistoryOf(initial);
  const sessions = sessionSwitch();
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(configure(SidebarRightDefault, { onScreenScope: "session" })),
      RootStandardFallback,
      TabTypesRow,
      ...provideMemoryRouter(history),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
    localStorage.clear();
  });
  app.get(Slots).installScope("session", sessions.adapter);
  return { app, router: app.get(Router), sessions, history };
}

/**
 * 在屏会话的 id（`mounted` 是唯一读口）。
 * @param right - 右栏契约面。
 * @returns 会话 id。
 */
function mountedSessionOf(
  right: SidebarRight,
): NonNullable<ReturnType<SidebarRight["mounted"]["getSnapshot"]>> {
  const sessionId = right.mounted.getSnapshot();
  if (sessionId === undefined) throw new Error("没有在屏会话");
  return sessionId;
}

describe("右栏每会话布局接状态层（right.*）", () => {
  test("变更写回地址：打开一个 tab 后 `right.tabs` / `right.active` / `right.expanded` 都在", async () => {
    const { app, router, history } = await mountApp();
    const right = app.get(SidebarRight);
    app.get(SidebarRightSurfaces).surfaceOf("s1");
    right.openTab("page-a");
    const tabs = right.tabsIn(mountedSessionOf(right));
    expect(tabs).toHaveLength(1);
    // `right.tabs` / `right.active` 记的是**内容身份**（`contentId`，编码过），不是 minted 的 `tab<N>`。
    expect(router.query("right").read("tabs")).toBe(contentOf(tabs[0]));
    expect(router.query("right").read("active")).toBe(contentOf(tabs[0]));
    expect(router.query("right").read("expanded")).toBe("1");
    expect(router.query("right").read("mode")).toBe("push");
    expect(history.location.search).toContain("right.tabs=");
  });

  test("URL 优先：地址里的 `right.*` 覆盖该会话持久化的布局", async () => {
    localStorage.setItem(
      "dsh.sidebar-right.v1.s1",
      JSON.stringify(persistedLayout({ expanded: false, mode: "push", tabs: true })),
    );
    const { app } = await mountApp("/?right.expanded=1&right.mode=fullscreen");
    const surface = app.get(SidebarRightSurfaces).surfaceOf("s1");
    const layout = surface?.getSnapshot().bySession["s1"]?.layout;
    expect(layout?.expanded).toBe(true);
    expect(layout?.mode).toBe("fullscreen");
  });

  test("URL 不带 `right.*` 时用该会话持久化的布局回填（并投影回地址）", async () => {
    localStorage.setItem(
      "dsh.sidebar-right.v1.s1",
      JSON.stringify(persistedLayout({ expanded: true, mode: "fullscreen", tabs: true })),
    );
    const { app, router } = await mountApp();
    const surface = app.get(SidebarRightSurfaces).surfaceOf("s1");
    const layout = surface?.getSnapshot().bySession["s1"]?.layout;
    expect(layout?.expanded).toBe(true);
    expect(layout?.mode).toBe("fullscreen");
    expect(router.query("right").read("expanded")).toBe("1");
    expect(router.query("right").read("mode")).toBe("fullscreen");
    expect(router.query("right").read("tabs"), "裸内容身份（`URLSearchParams` 只编码一次）").toBe(
      "sidebar://guide",
    );
  });

  test("`right.tabs` 只编码一次：地址里是单次编码、刷新（重新装配）后 tab 还在（幂等往返）", async () => {
    localStorage.setItem(
      "dsh.sidebar-right.v1.s1",
      JSON.stringify(persistedLayout({ expanded: true, mode: "push", tabs: true })),
    );
    const first = await mountApp();
    const right = first.app.get(SidebarRight);
    first.app.get(SidebarRightSurfaces).surfaceOf("s1");
    const contentId = right.tabsIn(mountedSessionOf(right))[0]?.contentId ?? "";
    expect(contentId.length).toBeGreaterThan(0);
    expect(first.history.location.search, "地址里单次编码（不是 %253A 那种双重编码）").toContain(
      encodeURIComponent(contentId),
    );
    expect(first.history.location.search, "没有双重编码残留").not.toContain("%25");
    await first.app.dispose();

    // 刷新：同一地址重新装配 → 读一次解码，contentId 与刷新前一致，tab 不被关掉。
    const second = await mountApp(
      `${first.history.location.pathname}${first.history.location.search}`,
    );
    const right2 = second.app.get(SidebarRight);
    second.app.get(SidebarRightSurfaces).surfaceOf("s1");
    expect(right2.tabsIn(mountedSessionOf(right2))[0]?.contentId, "刷新后 tab 还在").toBe(
      contentId,
    );
  });

  test("关掉最后一个 tab 后该会话的 `right.*` 键清掉", async () => {
    const { app, router, history } = await mountApp();
    const right = app.get(SidebarRight);
    app.get(SidebarRightSurfaces).surfaceOf("s1");
    right.openTab("page-a");
    const tab = right.tabsIn(mountedSessionOf(right))[0];
    if (tab === undefined) throw new Error("tab 没打开");
    expect(router.query("right").read("tabs")).toBe(contentOf(tab));
    right.close(tab.id);
    for (const key of ["expanded", "mode", "tabs", "active"]) {
      expect(router.query("right").read(key), `关光后 right.${key} 应清掉`).toBeUndefined();
    }
    expect(history.location.search).toBe("");
  });

  test("跨会话独立：切到另一个会话时地址换成它的布局", async () => {
    const { app, router, sessions } = await mountApp();
    const right = app.get(SidebarRight);
    const surfaces = app.get(SidebarRightSurfaces);
    surfaces.surfaceOf("s1");
    right.openTab("page-a");
    expect(router.query("right").read("tabs")).toBe(
      contentOf(right.tabsIn(mountedSessionOf(right))[0]),
    );

    sessions.use("s2");
    surfaces.surfaceOf("s2");
    expect(right.mounted.getSnapshot()).toBe("s2");
    expect(router.query("right").read("tabs"), "s2 没有 tab：与 s1 的布局独立").toBeUndefined();

    sessions.use("s1");
    expect(router.query("right").read("tabs"), "切回 s1 仍是它自己的布局").toBe(
      contentOf(right.tabsIn(mountedSessionOf(right))[0]),
    );
  });

  test("URL 点名 `session://<id>`（store 里没有）：按注册表认领后打开并 focus", async () => {
    const sessionTab = "session://abc";
    const { app } = await mountApp(
      `/?right.expanded=1&right.tabs=${encodeURIComponent(sessionTab)}&right.active=${encodeURIComponent(sessionTab)}`,
    );
    const right = app.get(SidebarRight);
    app.get(SidebarRightSurfaces).surfaceOf("s1");
    const tabs = right.tabsIn(mountedSessionOf(right));
    expect(
      tabs.map((tab) => tab.contentId),
      "URL 点名的会话 tab 被恢复出来",
    ).toContain(sessionTab);
  });

  test("URL 点名未知 contentId：忽略（不开、不报错）", async () => {
    const { app } = await mountApp(
      `/?right.expanded=1&right.tabs=${encodeURIComponent("mystery://nope")}`,
    );
    const right = app.get(SidebarRight);
    app.get(SidebarRightSurfaces).surfaceOf("s1");
    const tabs = right.tabsIn(mountedSessionOf(right));
    expect(
      tabs.some((tab) => tab.contentId === "mystery://nope"),
      "不认识的 contentId 不打开",
    ).toBe(false);
  });

  test("`right.tabs` 为空：URL 不点名任何 tab → 不开 tab", async () => {
    localStorage.setItem(
      "dsh.sidebar-right.v1.s1",
      JSON.stringify(persistedLayout({ expanded: true, mode: "push", tabs: false })),
    );
    const { app } = await mountApp("/?right.expanded=1&right.tabs=");
    const right = app.get(SidebarRight);
    app.get(SidebarRightSurfaces).surfaceOf("s1");
    expect(right.tabsIn(mountedSessionOf(right)), "空名单不开任何 tab").toHaveLength(0);
  });
});

describe("关掉最后一个非起始页 tab：自动折叠右栏并同步地址", () => {
  test("d1 两个 tab 关一个（剩非起始页）：不折叠；再关最后一个非起始页 → 折叠且地址同步", async () => {
    const { app, router } = await mountApp("/?right.expanded=1");
    const right = app.get(SidebarRight);
    const surfaces = app.get(SidebarRightSurfaces);
    surfaces.surfaceOf("s1");
    const sessionId = mountedSessionOf(right);
    const expanded = (): boolean | undefined =>
      surfaces.surfaceOf("s1")?.getSnapshot().bySession["s1"]?.layout.expanded;
    // 展开空列播下的起始页被 page-a 让位，再开 page-b → 两个非起始页 tab。
    right.openTab("page-a");
    right.openTab("page-b");
    const two = right.tabsIn(sessionId);
    expect(
      two.map((tab) => tab.contentId),
      "起始页已让位，剩两个非起始页 tab",
    ).toEqual(["sidebar://page-a", "sidebar://page-b"]);
    expect(expanded(), "开 tab 后右栏展开").toBe(true);

    const first = two[0];
    const second = two[1];
    if (first === undefined || second === undefined) throw new Error("tab 没开出来");
    right.close(first.id);
    expect(
      right.tabsIn(sessionId).map((tab) => tab.contentId),
      "还剩一个非起始页 tab",
    ).toEqual(["sidebar://page-b"]);
    expect(expanded(), "还开着 tab 时关一个不折叠").toBe(true);
    expect(router.query("right").read("expanded"), "地址里仍是展开").toBe("1");
    expect(router.query("right").read("tabs")).toBe("sidebar://page-b");

    right.close(second.id);
    expect(right.tabsIn(sessionId), "右栏空了").toHaveLength(0);
    expect(expanded(), "关掉最后一个非起始页 tab → 自动折叠").toBe(false);
    for (const key of ["expanded", "mode", "tabs", "active"]) {
      expect(router.query("right").read(key), `折叠后 right.${key} 清掉`).toBeUndefined();
    }
  });
});

describe("起始页显隐：有别的 tab 时隐藏，手动点 `+`（openTab guide）才显示", () => {
  test("g1 展开空列：唯一的 tab 是起始页 guide", async () => {
    const { app } = await mountApp("/?right.expanded=1");
    const right = app.get(SidebarRight);
    app.get(SidebarRightSurfaces).surfaceOf("s1");
    expect(
      right.tabsIn(mountedSessionOf(right)).map((tab) => tab.contentId),
      "空列展开时 settle 播下的就是起始页",
    ).toEqual(["sidebar://guide"]);
  });

  test("g2 打开非起始页 tab：起始页让位不显示；手动点 `+`（openTab guide）才显示", async () => {
    const { app, router } = await mountApp("/?right.expanded=1");
    const right = app.get(SidebarRight);
    app.get(SidebarRightSurfaces).surfaceOf("s1");
    const sessionId = mountedSessionOf(right);
    right.openTab("page-a");
    expect(
      right.tabsIn(sessionId).map((tab) => tab.contentId),
      "起始页被新内容换掉：tab 栏上没有它",
    ).toEqual(["sidebar://page-a"]);
    expect(router.query("right").read("tabs"), "地址里也没有起始页").toBe("sidebar://page-a");

    right.openTab("guide");
    expect(
      right.tabsIn(sessionId).map((tab) => tab.contentId),
      "手动打开的起始页显示在 page-a 旁边",
    ).toEqual(["sidebar://page-a", "sidebar://guide"]);
    expect(router.query("right").read("tabs")?.split(","), "地址两项").toEqual([
      "sidebar://page-a",
      "sidebar://guide",
    ]);
  });

  test("g3 深链点名非起始页 tab：恢复后起始页让位，不显示", async () => {
    // 深链认领走 `candidates`（按注册表的 patterns），所以点名的是资源类的项（`session://`）。
    const { app } = await mountApp("/?right.expanded=1&right.tabs=session%3A%2F%2Fabc");
    const right = app.get(SidebarRight);
    app.get(SidebarRightSurfaces).surfaceOf("s1");
    expect(
      right.tabsIn(mountedSessionOf(right)).map((tab) => tab.contentId),
      "深链恢复出来的 tab 把起始页换掉",
    ).toEqual(["session://abc"]);
  });
});
