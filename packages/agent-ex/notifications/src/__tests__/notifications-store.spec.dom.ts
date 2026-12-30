// store 与系统通知：`NotificationsApi` → store（排序、未读计数、去重）→ Web Notifications。
//
// 驱动方式是 `NotificationsApi` + 假 fetch：URL / 方法 / JSON 体都走真的 `apiClient`，只有网络那一跳被替掉；
// 系统通知用 `globalThis.Notification` 的替身（happy-dom 没有这套 API），断言弹了什么、点了之后发生什么。
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { ClientConnectionDefault, provideClientConnection } from "@morlay/zephyr-app/ui";
import { Locale, Router } from "@morlay/zephyr-ui/contract";
import { onTestFinished, vi } from "vitest";
import type { ApprovalNotificationItem } from "@morlay/notifications/endpoint";
import { NotificationsApi } from "../ui/notifications.api.ts";
import { NotificationsLocales } from "../ui/notifications-locales.contribution.ts";
import { PANEL_PATH } from "../ui/notifications.panel.ts";
import { NotificationsStore } from "../ui/notifications.store.ts";
import { SystemNotifications } from "../ui/system-notifications.ts";
import { zh } from "../ui/locales.ts";

const HOST = "http://127.0.0.1:7331";
const BASE = HOST + "/api/notifications/v1";

/**
 * 本用例收尾：还原全局替身（`Notification` / `focus`）与 spy。
 *
 * 用 `onTestFinished` 而不是 `afterEach`：本仓的 lint 不许用例写钩子。
 */
function trackCleanup(): void {
  onTestFinished(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

/** 一次真的发出去的请求。 */
interface FetchCall {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

/** 一份响应体：列表那一份（一条 items），或单条条目（写口回它）。 */
interface Reply {
  readonly items?: readonly unknown[];
  readonly item?: unknown;
}

/** 一条提问条目的 wire 形状。 */
function itemOf(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    kind: "question",
    sessionId: "s-1",
    questions: [{ id: "q1", question: `问题 ${id}？` }],
    state: "pending",
    createdAt: 1_000,
    read: false,
    ...extra,
  };
}

/** 一条待批审批条目的 wire 形状。 */
const APPROVAL: ApprovalNotificationItem = {
  id: "approval:a-1",
  kind: "approval",
  sessionId: "s-1",
  state: "pending",
  createdAt: 1_500,
  read: false,
  toolName: "bash",
  callId: "call-9",
  reason: "要执行 rm -rf build",
  target: { agentId: "s-1", event: "approval/request", callId: "call-9" },
};

/** `globalThis.Notification` 的替身：记下每一次构造与点击回调。 */
class FakeNotification {
  static permission: NotificationPermission = "granted";

  static instances: FakeNotification[] = [];

  static requested = 0;

  /** 构造时抛错（浏览器策略 / 非安全上下文）：用例设它来验「失败不静默」。 */
  static throwOnConstruct: string | undefined;

  /** 浏览器拒绝（`error` 事件）：用例设它来验「失败不静默」。 */
  static rejectOnShow = false;

  static requestPermission = async (): Promise<NotificationPermission> => {
    FakeNotification.requested += 1;
    FakeNotification.permission = "granted";
    return "granted";
  };

  readonly listeners = new Map<string, (() => void)[]>();

  constructor(
    readonly title: string,
    readonly options?: { readonly body?: string },
  ) {
    if (FakeNotification.throwOnConstruct !== undefined) {
      throw new Error(FakeNotification.throwOnConstruct);
    }
    FakeNotification.instances.push(this);
  }

  addEventListener(type: "click" | "close" | "show" | "error", listener: () => void): void {
    if (type === "click" || type === "close") {
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }
    if (type === "show" && !FakeNotification.rejectOnShow) listener();
    if (type === "error" && FakeNotification.rejectOnShow) listener();
  }

  /** 用户点了这条通知。 */
  click(): void {
    for (const listener of this.listeners.get("click") ?? []) listener();
  }

  /** 通知被系统 / 用户关掉（`close` 事件）。 */
  close(): void {
    for (const listener of this.listeners.get("close") ?? []) listener();
  }
}

/** 通知对象还留着的引用（读 `SystemNotifications` 的内部集合：验 Chrome GC 坑的防护）。 */
function shownRefsOf(system: SystemNotifications): ReadonlySet<unknown> | undefined {
  const value: unknown = Reflect.get(system, "shown");
  return value instanceof Set ? value : undefined;
}

/** 桌面壳通知桥的替身：记下 `show` 的入参、按需回执，并可模拟点击推送。 */
function desktopBridgeStub(reply: unknown): {
  readonly calls: unknown[];
  readonly emitClick: (id: string) => void;
  readonly bridge: {
    show(input: unknown): Promise<unknown>;
    onClick(listener: (id: string) => void): () => void;
  };
} {
  const calls: unknown[] = [];
  const listeners: ((id: string) => void)[] = [];
  return {
    calls,
    emitClick: (id: string) => {
      for (const listener of listeners) listener(id);
    },
    bridge: {
      show: async (input: unknown) => {
        calls.push(input);
        return reply;
      },
      onClick: (listener: (id: string) => void) => {
        listeners.push(listener);
        return () => {};
      },
    },
  };
}

/** 被 push 过的地址（假 router 的唯一副作用）。 */
const pushedPaths: string[] = [];

/** 假的 router：只记 `push`（其余面本用例不碰）。 */
const routerStub = {
  match: () => undefined,
  onChange: () => () => {},
  query: () => ({ read: () => undefined, write: () => {}, entries: () => ({}) }),
  push(path: string) {
    pushedPaths.push(path);
  },
  replace: () => {},
  subscribeApplied: () => () => {},
};

/** 字典替身：`register` 按上游语义抛重名，`bind` 直接给中文字典的值。 */
const localeStub = {
  register: () => () => {},
  bind: () => (key: string) => (zh as Record<string, string>)[key] ?? key,
  getSnapshot: () => ({ revision: 0 }),
  subscribe: () => () => {},
};

/** 一份装配：真连接（给了 origin）+ 假 fetch + store。 */
interface Booted {
  readonly store: NotificationsStore;
  readonly api: NotificationsApi;
  readonly system: SystemNotifications;
  readonly calls: FetchCall[];
  readonly setReply: (next: Reply) => void;
  readonly dispose: () => Promise<void>;
}

/** 起一份最小装配（不含轮询行：定时器由装配面挂，用例自己 drive）。 */
async function boot(
  initial: Reply,
  options: {
    readonly permission?: NotificationPermission;
    readonly fetch?: typeof globalThis.fetch;
  } = {},
): Promise<Booted> {
  trackCleanup();
  const calls: FetchCall[] = [];
  let reply: Reply = initial;
  const recordingFetch: typeof globalThis.fetch = async (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const bodyText = typeof init?.body === "string" ? init.body : undefined;
    const requestBody: unknown = bodyText === undefined ? undefined : JSON.parse(bodyText);
    calls.push({
      method: init?.method ?? "GET",
      url,
      body: requestBody,
    });
    // 审批决定是无体响应（204）：store 不看响应体，只要状态码是 2xx。
    if (url.endsWith("/decide")) {
      return new Response(null, { status: 204 });
    }
    const body = url.endsWith("/items") ? { items: reply.items ?? [] } : reply.item;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const fakeFetch = options.fetch ?? recordingFetch;
  FakeNotification.permission = options.permission ?? "granted";
  FakeNotification.instances = [];
  FakeNotification.requested = 0;
  FakeNotification.throwOnConstruct = undefined;
  FakeNotification.rejectOnShow = false;
  vi.stubGlobal("Notification", FakeNotification);
  const app = await bootstrapApplication({
    providers: [
      ...provideClientConnection(configure(ClientConnectionDefault, { origin: HOST })),
      { provide: Locale, useValue: localeStub },
      { provide: Router, useValue: routerStub },
      NotificationsApi,
      SystemNotifications,
      NotificationsLocales,
      NotificationsStore,
    ],
    timeoutMs: 10_000,
  });
  app.get(NotificationsApi).fetch = fakeFetch;
  const api = app.get(NotificationsApi);
  return {
    store: app.get(NotificationsStore),
    api,
    system: app.get(SystemNotifications),
    calls,
    setReply: (next: Reply) => {
      reply = next;
    },
    dispose: async () => {
      await app.dispose();
    },
  };
}

describe("通知 store 走 REST（/api/notifications/v1）", () => {
  test("refresh：未答 / 未读优先、时间倒序，未读计数 = 未读条目数（两种 kind 一个口径）", async () => {
    const booted = await boot({
      items: [
        itemOf("answered", { state: "answered", read: true, createdAt: 9_000 }),
        itemOf("pending-new", { createdAt: 3_000 }),
        itemOf("pending-old", { createdAt: 1_000 }),
        APPROVAL,
      ],
    });
    try {
      await booted.store.refresh();
      const snapshot = booted.store.snapshot();
      expect(snapshot.loaded).toBe(true);
      expect(snapshot.items.map((item) => item.id)).toEqual([
        "pending-new",
        APPROVAL.id,
        "pending-old",
        "answered",
      ]);
      expect(booted.store.unreadCount()).toBe(3);
      expect(booted.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
        "GET " + BASE + "/items",
      ]);
    } finally {
      await booted.dispose();
    }
  });

  test("首轮只登记不弹；之后新出现的 pending 条目各弹一条（提问与审批按 kind 给文案），同条不重复", async () => {
    const booted = await boot({ items: [itemOf("old")] });
    try {
      await booted.store.refresh();
      expect(FakeNotification.instances, "页面刚打开时已有的待答项不该一次弹满屏").toHaveLength(0);

      booted.setReply({
        items: [itemOf("old"), itemOf("new", { createdAt: 2_000 }), APPROVAL],
      });
      await booted.store.refresh();
      expect(FakeNotification.instances).toHaveLength(2);
      const [first, second] = FakeNotification.instances;
      expect(first?.title).toBe("有一条新的通知");
      expect(first?.options?.body).toContain("问题 new？");
      expect(first?.options?.body).toContain("s-1");
      expect(second?.title).toBe("有一条待批准的审批");
      expect(second?.options?.body).toContain("bash");
      expect(second?.options?.body).toContain("要执行 rm -rf build");

      // 再拉一次同样的列表：一条都不再弹。
      await booted.store.refresh();
      expect(FakeNotification.instances).toHaveLength(2);
    } finally {
      await booted.dispose();
    }
  });

  test("已读 / 已跳过的条目新出现也不弹（不打扰）", async () => {
    const booted = await boot({ items: [] });
    try {
      await booted.store.refresh();
      booted.setReply({
        items: [
          itemOf("read-one", { read: true }),
          itemOf("skipped-one", { state: "skipped" }),
          {
            ...APPROVAL,
            id: "approval:decided",
            state: "approved",
            decision: "allowed-once",
            read: true,
          },
        ],
      });
      await booted.store.refresh();
      expect(FakeNotification.instances).toHaveLength(0);
    } finally {
      await booted.dispose();
    }
  });

  test("没授权就不弹（permission 不是 granted），但快照照常更新", async () => {
    const booted = await boot({ items: [] }, { permission: "default" });
    try {
      await booted.store.refresh();
      booted.setReply({ items: [itemOf("new")] });
      await booted.store.refresh();
      expect(FakeNotification.instances).toHaveLength(0);
      expect(booted.store.snapshot().items.map((item) => item.id)).toEqual(["new"]);
      expect(booted.store.permission()).toBe("default");
      // 未授权是正常不弹，不是失败：不该往「系统通知失败原因」里记东西。
      expect(booted.store.lastSystemNotificationError()).toBeUndefined();
    } finally {
      await booted.dispose();
    }
  });

  test("show 抛错：store 不崩、记下原因并告警（不静默）", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const booted = await boot({ items: [] });
    try {
      await booted.store.refresh();
      FakeNotification.throwOnConstruct = "非安全上下文禁止通知";
      booted.setReply({ items: [itemOf("boom")] });
      await expect(booted.store.refresh()).resolves.toBeUndefined();
      await vi.waitFor(() => {
        expect(booted.store.lastSystemNotificationError()).toBe("非安全上下文禁止通知");
      });
      // 失败原因同时进快照（面板据此显示一行原因）。
      expect(booted.store.snapshot().systemError).toBe("非安全上下文禁止通知");
      expect(warn).toHaveBeenCalled();
      // 列表快照照常更新：系统通知失败不拖累通知中心本身。
      expect(booted.store.snapshot().items.map((item) => item.id)).toEqual(["boom"]);
    } finally {
      await booted.dispose();
    }
  });

  test("浏览器拒绝（error 事件）：store 记下原因并告警（不静默）", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const booted = await boot({ items: [] });
    try {
      await booted.store.refresh();
      FakeNotification.rejectOnShow = true;
      booted.setReply({ items: [itemOf("blocked")] });
      await booted.store.refresh();
      await vi.waitFor(() => {
        expect(booted.store.lastSystemNotificationError()).toContain("浏览器拒绝了这条通知");
      });
      expect(warn).toHaveBeenCalled();
      // 下一条弹出来之后清掉「上一次失败」（面板那行原因跟着消失）。
      FakeNotification.rejectOnShow = false;
      booted.setReply({ items: [itemOf("blocked"), itemOf("ok", { createdAt: 2_000 })] });
      await booted.store.refresh();
      await vi.waitFor(() => {
        expect(booted.store.lastSystemNotificationError()).toBeUndefined();
      });
      expect(booted.store.snapshot().systemError).toBeUndefined();
    } finally {
      await booted.dispose();
    }
  });

  test("浏览器通知对象弹出后保留引用（GC 会收掉通知），点击或关闭后释放", async () => {
    const booted = await boot({ items: [] });
    try {
      await booted.store.refresh();
      booted.setReply({ items: [itemOf("keep-1")] });
      await booted.store.refresh();
      await vi.waitFor(() => {
        expect(FakeNotification.instances).toHaveLength(1);
      });
      const shown = shownRefsOf(booted.system);
      expect(shown?.size).toBe(1);
      const first = FakeNotification.instances[0];
      if (first === undefined) throw new Error("应该弹了一条系统通知");
      first.click();
      expect(shown?.size).toBe(0);
      // 第二条用 close 释放（用户没点、通知被系统关掉的情况）。
      booted.setReply({
        items: [itemOf("keep-1"), itemOf("keep-2", { createdAt: 2_000 })],
      });
      await booted.store.refresh();
      await vi.waitFor(() => {
        expect(FakeNotification.instances).toHaveLength(2);
      });
      expect(shown?.size).toBe(1);
      FakeNotification.instances[1]?.close();
      expect(shown?.size).toBe(0);
    } finally {
      await booted.dispose();
    }
  });

  test("桌面壳里走主进程桥：成功则弹、点击按 id 打开面板（不看渲染进程 permission）", async () => {
    pushedPaths.length = 0;
    const bridge = desktopBridgeStub({ ok: true, id: "n-1" });
    vi.stubGlobal("__DSH_NOTIFICATIONS__", bridge.bridge);
    const booted = await boot({ items: [] }, { permission: "denied" });
    try {
      await booted.store.refresh();
      booted.setReply({ items: [itemOf("new")] });
      await booted.store.refresh();
      await vi.waitFor(() => {
        expect(bridge.calls).toHaveLength(1);
      });
      expect(bridge.calls[0]).toMatchObject({ title: "有一条新的通知" });
      expect(FakeNotification.instances, "有桌面桥时不再走 HTML5 Notification").toHaveLength(0);
      expect(booted.store.lastSystemNotificationError()).toBeUndefined();
      bridge.emitClick("n-1");
      expect(pushedPaths).toEqual([PANEL_PATH]);
    } finally {
      await booted.dispose();
    }
  });

  test("桌面桥回失败原因：store 记下原因并告警（不静默）", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bridge = desktopBridgeStub({
      ok: false,
      reason: "Notifications are not allowed for this application",
      id: "n-2",
    });
    vi.stubGlobal("__DSH_NOTIFICATIONS__", bridge.bridge);
    const booted = await boot({ items: [] });
    try {
      await booted.store.refresh();
      booted.setReply({ items: [itemOf("new")] });
      await booted.store.refresh();
      await vi.waitFor(() => {
        expect(booted.store.lastSystemNotificationError()).toBe(
          "Notifications are not allowed for this application",
        );
      });
      expect(warn).toHaveBeenCalled();
    } finally {
      await booted.dispose();
    }
  });

  test("点了系统通知：聚焦窗口并切到通知面板（推 /notifications）", async () => {
    const focus = vi.fn();
    vi.stubGlobal("focus", focus);
    pushedPaths.length = 0;
    const booted = await boot({ items: [] });
    try {
      await booted.store.refresh();
      booted.setReply({ items: [itemOf("new")] });
      await booted.store.refresh();
      const notification = FakeNotification.instances[0];
      if (notification === undefined) throw new Error("应该弹了一条系统通知");
      notification.click();
      expect(focus).toHaveBeenCalledTimes(1);
      expect(pushedPaths).toEqual([PANEL_PATH]);
    } finally {
      await booted.dispose();
    }
  });

  test("answer / ignore / markRead 打在 REST 上，各自刷新一次列表", async () => {
    const booted = await boot({ items: [itemOf("call-1")] });
    try {
      booted.setReply({ items: [itemOf("call-1")], item: itemOf("call-1", { state: "answered" }) });
      await booted.store.refresh();
      booted.calls.length = 0;
      await booted.store.answer("call-1", [{ id: "q1", selected: ["先别发"] }]);
      await booted.store.ignore("call-1");
      await booted.store.markRead("call-1");
      expect(booted.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
        "POST " + BASE + "/items/call-1/answer",
        "GET " + BASE + "/items",
        "POST " + BASE + "/items/call-1/ignore",
        "GET " + BASE + "/items",
        "POST " + BASE + "/items/call-1/read",
        "GET " + BASE + "/items",
      ]);
      expect(booted.calls[0]?.body).toEqual({ answers: [{ id: "q1", selected: ["先别发"] }] });
    } finally {
      await booted.dispose();
    }
  });

  test("decideApproval：POST /items/{itemId}/decide 后刷新列表（条目转结果态、未读计数跟着减）", async () => {
    const booted = await boot({ items: [APPROVAL] });
    try {
      await booted.store.refresh();
      expect(booted.store.unreadCount()).toBe(1);
      booted.calls.length = 0;
      booted.setReply({
        items: [{ ...APPROVAL, state: "approved", decision: "allowed-once", read: true }],
      });
      await booted.store.decideApproval(APPROVAL, "allowed-once");
      expect(booted.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
        "POST " + BASE + "/items/approval%3Aa-1/decide",
        "GET " + BASE + "/items",
      ]);
      expect(booted.calls[0]?.body).toEqual({ decision: "allowed-once" });
      const decided = booted.store.snapshot().items[0];
      expect(decided?.kind === "approval" ? decided.state : undefined).toBe("approved");
      expect(booted.store.unreadCount()).toBe(0);
    } finally {
      await booted.dispose();
    }
  });

  test("读失败：记下原因、不抛（轮询不会变成未处理拒绝）", async () => {
    const failingFetch: typeof globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          code: 500,
          msg: "宿主挂了",
          errors: [{ code: "E", message: "宿主挂了" }],
        }),
        { status: 500, headers: { "content-type": "application/json" } },
      );
    const booted = await boot({ items: [] }, { fetch: failingFetch });
    try {
      await expect(booted.store.refresh()).resolves.toBeUndefined();
      const snapshot = booted.store.snapshot();
      expect(snapshot.loaded).toBe(false);
      expect(snapshot.error).toContain("宿主挂了");
    } finally {
      await booted.dispose();
    }
  });

  test("requestPermission 走 Notification.requestPermission，权限态跟着变", async () => {
    const booted = await boot({ items: [] }, { permission: "default" });
    try {
      expect(booted.store.permission()).toBe("default");
      await booted.store.requestPermission();
      expect(FakeNotification.requested).toBe(1);
      expect(booted.store.permission()).toBe("granted");
    } finally {
      await booted.dispose();
    }
  });
});
