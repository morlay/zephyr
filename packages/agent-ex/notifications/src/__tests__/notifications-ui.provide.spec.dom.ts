// 装配面守护：`provideNotificationsUi()` 装出侧栏「通知」入口（`sidebar.panellist`）、入口上的未读计数
// （`sidebar.panellist.trailing`）与 `main` 的通知面板三件东西，卸载时注册与字典都撤销干净。
//
// 只装本面 + 最小槽位宿主（`provideUi` 剔掉布局与真字典：root 位置自己声明，位置由用例声明出来），
// 不引上游 client 行（那批产物是浏览器模块工厂，node 侧加载不了）。
import type { ReactNode } from "react";
import { bootstrapApplication, configure, without } from "@morlay/zephyr";
import { ConfigFormsInMemory } from "@morlay/zephyr-app/ui";
import { ClientConnectionDefault, provideClientConnection } from "@morlay/zephyr-app/ui";
import { RemoteClient, RemoteTransport } from "@morlay/zephyr-app/ui";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";
import { LayoutDefault, LocaleDefault, provideUi } from "@morlay/zephyr-ui/ui";
import { onTestFinished, vi } from "vitest";
import { LOCALE_NS, zh } from "../ui/locales.ts";
import { NotificationsApi } from "../ui/notifications.api.ts";
import { POLL_INTERVAL_MS } from "../ui/notifications-poller.ts";
import { NotificationsStore } from "../ui/notifications.store.ts";
import { PANEL_ID, PANEL_ORDER } from "../ui/notifications.panel.ts";
import { provideNotificationsUi } from "../ui/notifications.provide.ts";

const HOST = "http://127.0.0.1:7331";

/**
 * 本用例收尾：还原全局替身（`fetch`）。
 *
 * 用 `onTestFinished` 而不是 `afterEach`：本仓的 lint 不许用例写钩子。
 */
function trackCleanup(): void {
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
}

// 三个子槽的声明表：形状照生产（`sidebar.panel.icon` / `sidebar.panel.trailing` 两个工厂声明 panellist 与它的 trailing 格，
// `ui-layout` 的 root 声明 `main`）。
const ROOT_CHILDREN = {
  main: { kind: "keyed", scope: "root" },
  "sidebar.panellist": { kind: "list", scope: "root" },
  "sidebar.panellist.trailing": { kind: "list", scope: "root", inline: true },
} as const;

/** root 宿主：把声明的子槽渲染出来（声明即授权，不渲染就等于没声明）。 */
function RootHost(props: { renderSlot(key: string, owner?: unknown): ReactNode }): ReactNode {
  return props.renderSlot("main");
}

// 字典替身：照上游语义记账（同一 ns + locale 二次注册抛，disposer 摘掉本次注册的那几档）。
const dictionaries = new Map<string, Map<string, Record<string, string>>>();
const localeStub = {
  register: (
    ns: string,
    localeOrDicts: string | Record<string, Record<string, string>>,
    dict?: Record<string, string>,
  ): (() => void) => {
    const entries: Record<string, Record<string, string>> = typeof localeOrDicts === "string"
      ? { [localeOrDicts]: dict ?? {} }
      : localeOrDicts;
    const byLocale = dictionaries.get(ns) ?? new Map<string, Record<string, string>>();
    for (const [locale, values] of Object.entries(entries)) {
      if (byLocale.has(locale))
        throw new Error(`locale namespace "${ns}" already has locale "${locale}"`);
      byLocale.set(locale, values);
    }
    dictionaries.set(ns, byLocale);
    return () => {
      for (const locale of Object.keys(entries)) byLocale.delete(locale);
    };
  },
  bind: (ns: string) => (key: string) => {
    const byLocale = dictionaries.get(ns);
    const dict = byLocale?.get("zh") ?? byLocale?.get("en");
    return dict?.[key] ?? key;
  },
  getSnapshot: () => ({ revision: 0 }),
  subscribe: () => () => {},
};

/** 这一份装配里列表接口回的列表（用例改它来模拟新通知出现）。 */
let listReply: { items: unknown[] } = { items: [] };

/** 假 fetch：轮询行 `onInit` 会拉一次列表，按 `listReply` 回（不碰真网络）。 */
const fakeListFetch: typeof globalThis.fetch = async () =>
  new Response(JSON.stringify(listReply), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

/** `globalThis.Notification` 的替身：记下构造（happy-dom 没有这套 API）。 */
class FakeNotification {
  static permission: NotificationPermission = "granted";

  static instances: FakeNotification[] = [];

  static requestPermission = async (): Promise<NotificationPermission> => "granted";

  constructor(
    readonly title: string,
    readonly options?: { readonly body?: string },
  ) {
    FakeNotification.instances.push(this);
  }

  addEventListener(type: string, listener: () => void): void {
    // 构造成功即视为已显示（真浏览器由 `show` 事件确认）。
    if (type === "show") listener();
  }
}

// 转发面的替身：`ThemeDefault`（`provideUi` 里那一行）的上游 inject 声明里有 `remote`，装配期要它在场。
const remoteStub = {
  $mount: async () => async () => {},
  invoke: async () => ({ ok: true, value: undefined }),
};

/** 装一份：最小槽位宿主 + 通知的浏览器半，再声明三个子槽并等贡献注册上。 */
async function boot(): Promise<{
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly slots: Slots;
}> {
  trackCleanup();
  listReply = { items: [] };
  FakeNotification.instances = [];
  vi.stubGlobal("fetch", fakeListFetch);
  dictionaries.clear();
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      ...provideClientConnection(configure(ClientConnectionDefault, { origin: HOST })),
      ...provideUi(without(LocaleDefault), without(LayoutDefault)),
      { provide: Locale, useValue: localeStub },
      { provide: RemoteClient, useValue: remoteStub },
      { provide: RemoteTransport, useValue: remoteStub },
      ...provideNotificationsUi(),
    ],
    timeoutMs: 30_000,
  });
  const slots = app.get(Slots);
  slots.register({ name: "root", inject: () => ({}), children: ROOT_CHILDREN }, RootHost);
  // 槽位声明之后再等一拍：`slots.inject` 的贡献在声明出现后才注册（微任务）。
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
  return { app, slots };
}

describe("通知的浏览器半装配", () => {
  test("侧栏入口、未读计数与 main 面板按同一个 id 成对注册", async () => {
    const { app, slots } = await boot();
    try {
      // `main` 的条目：侧栏点条目时 `layout.selectPanel(id)` 要能在 `main` 里找到这一格。
      expect(slots.entries("main").map((entry) => entry.options.key)).toEqual([PANEL_ID]);
      const rows = slots.entriesOfSlot("sidebar.panellist");
      expect(rows.map((entry) => entry.options.id)).toEqual([PANEL_ID]);
      expect(rows[0]?.options.order).toBe(PANEL_ORDER);
      // 侧栏条目的文案来自本包字典（`panel` 键），不是写死的字符串。
      const label = rows[0]?.options.label;
      if (typeof label !== "function") throw new Error("侧栏条目的 label 应该是函数（字典绑定）");
      expect([zh.panel, "Notifications"]).toContain(label());
      // 未读计数挂在同一个 id 的 trailing 格上（上游按 id 配对渲染）。
      expect(
        slots.entriesOfSlot("sidebar.panellist.trailing").map((entry) => entry.options.id),
      ).toEqual([PANEL_ID]);
      // 字典真注册上了：`bind(NS)` 出的是字典值，不是原始键。
      expect(app.get(Locale).bind(LOCALE_NS)("panel")).toBe(zh.panel);
      expect(dictionaries.get(LOCALE_NS)?.get("zh")?.panel).toBe(zh.panel);
    } finally {
      await app.dispose();
    }
  });

  test("store 装起来了、轮询行拉了列表；卸载后注册与字典都撤销", async () => {
    const { app, slots } = await boot();
    const store = app.get(NotificationsStore);
    await store.refresh();
    expect(store.snapshot().loaded).toBe(true);
    expect(store.unreadCount()).toBe(0);
    expect(app.get(NotificationsApi)).toBeDefined();
    await app.dispose();
    // 卸载归零：位置的注册与字典都撤销了（否则重装本面会撞 / 残留幽灵条目）。
    expect(slots.entriesOfSlot("sidebar.panellist")).toEqual([]);
    expect(slots.entriesOfSlot("sidebar.panellist.trailing")).toEqual([]);
    expect(dictionaries.get(LOCALE_NS)?.get("zh")).toBeUndefined();
  });

  test("轮询行真的在跑：新出现的待答通知经定时器拉取并弹系统通知", async () => {
    // 只假定时器（轮询的 interval）：装配期的真实 setTimeout（等槽位注册、`waitFor`）照常。
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.stubGlobal("Notification", FakeNotification);
    const { app } = await boot();
    const store = app.get(NotificationsStore);
    // 首轮（onInit 立刻拉的那次）是 baseline：空列表登记，不弹。
    await vi.waitFor(() => {
      expect(store.snapshot().loaded).toBe(true);
    });
    expect(FakeNotification.instances).toHaveLength(0);
    // 服务端出现一条新的待答通知；推进一个轮询间隔。
    listReply = {
      items: [
        {
          id: "call-1",
          kind: "question",
          sessionId: "s-1",
          questions: [{ id: "q1", question: "继续吗？" }],
          state: "pending",
          createdAt: 1_000,
          read: false,
        },
      ],
    };
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await vi.waitFor(() => {
      expect(FakeNotification.instances).toHaveLength(1);
    });
    expect(FakeNotification.instances[0]?.title).toBe("有一条新的通知");
    await app.dispose();
  });
});
