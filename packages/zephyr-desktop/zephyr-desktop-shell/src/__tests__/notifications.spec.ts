// 系统通知的主进程桥：准入（只认本窗口的 renderer）、`show` / `failed` / 超时回执、点击推送。
//
// 不起 Electron：假 `Notification` 把事件交给用例手动触发（真机行为在真机门看）。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished, vi } from "vitest";
import type { ElectronInvokeEvent } from "../electron-like.ts";
import { DESKTOP_IPC } from "../ipc.ts";
import {
  installNotificationBridge,
  NOTIFICATION_REPLY_TIMEOUT_MS,
  type NotificationHost,
  type NotificationWindow,
} from "../notifications.ts";

/** 构造出来的通知：用例自己 emit 事件（`show` / `failed` / `click` / `close`）。 */
class FakeNotification {
  static supported = true;

  static created: FakeNotification[] = [];

  static isSupported(): boolean {
    return FakeNotification.supported;
  }

  readonly listeners = new Map<string, ((...args: unknown[]) => void)[]>();

  closed = false;

  constructor(readonly options: { readonly title: string; readonly body: string }) {
    FakeNotification.created.push(this);
  }

  on(event: string, listener: (...args: unknown[]) => void): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }

  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }

  show(): void {}

  close(): void {
    this.closed = true;
  }
}

/** 假 `ipcMain`：只记 `notificationShow` 的 handler，用例按通道调用。 */
function fakeHost(): {
  readonly host: NotificationHost;
  readonly call: (event: ElectronInvokeEvent, ...args: unknown[]) => Promise<unknown>;
} {
  let handler: ((event: ElectronInvokeEvent, ...args: unknown[]) => Promise<unknown>) | undefined;
  const host: NotificationHost = {
    ipcMain: {
      handle(channel, listener) {
        if (channel === DESKTOP_IPC.notificationShow) handler = listener;
      },
    },
    Notification: FakeNotification,
  };
  return {
    host,
    call: async (event, ...args) => {
      if (handler === undefined) throw new Error("notificationShow 没注册");
      return await handler(event, ...args);
    },
  };
}

/** 假窗口：记下发给渲染进程的推送。 */
function fakeWindow(senderId = 7): NotificationWindow & {
  readonly sent: { readonly channel: string; readonly args: readonly unknown[] }[];
} {
  const sent: { readonly channel: string; readonly args: readonly unknown[] }[] = [];
  return {
    webContents: {
      send: (channel: string, ...args: unknown[]) => {
        sent.push({ channel, args });
      },
    },
    owns: (id: number) => id === senderId,
    sent,
  };
}

const OWN_EVENT: ElectronInvokeEvent = { sender: { id: 7 } };
const STRANGER_EVENT: ElectronInvokeEvent = { sender: { id: 9 } };
const REQUEST = { title: "有一条新的通知", body: "问题？\nsession: s-1" };

describe("系统通知的主进程桥", () => {
  test("不是本窗口的 renderer：拒绝，且不构造通知", async () => {
    FakeNotification.created = [];
    const { host, call } = fakeHost();
    const window = fakeWindow();
    installNotificationBridge(host, window);
    const reply = await call(STRANGER_EVENT, REQUEST);
    expect(reply).toMatchObject({ ok: false, reason: "不是本窗口的请求" });
    expect(FakeNotification.created).toEqual([]);
  });

  test("show 事件回执成功；点击推送给渲染侧", async () => {
    FakeNotification.created = [];
    const { host, call } = fakeHost();
    const window = fakeWindow();
    installNotificationBridge(host, window);
    const pending = call(OWN_EVENT, REQUEST);
    const notification = FakeNotification.created[0];
    if (notification === undefined) throw new Error("应该构造了一条通知");
    expect(notification.options).toEqual(REQUEST);
    notification.emit("show");
    const reply = await pending;
    expect(reply).toMatchObject({ ok: true });
    notification.emit("click");
    expect(window.sent).toEqual([
      { channel: DESKTOP_IPC.notificationClicked, args: [expect.any(String)] },
    ]);
  });

  test("failed 事件：失败原因原样回执（不静默）", async () => {
    FakeNotification.created = [];
    const { host, call } = fakeHost();
    const window = fakeWindow();
    installNotificationBridge(host, window);
    const pending = call(OWN_EVENT, REQUEST);
    const notification = FakeNotification.created[0];
    if (notification === undefined) throw new Error("应该构造了一条通知");
    notification.emit("failed", {}, "Notifications are not allowed for this application");
    const reply = await pending;
    expect(reply).toMatchObject({
      ok: false,
      reason: "Notifications are not allowed for this application",
    });
  });

  test("系统不支持桌面通知：直接回原因，不构造通知", async () => {
    FakeNotification.created = [];
    FakeNotification.supported = false;
    const { host, call } = fakeHost();
    const window = fakeWindow();
    installNotificationBridge(host, window);
    const reply = await call(OWN_EVENT, REQUEST);
    expect(reply).toMatchObject({ ok: false, reason: "这个系统不支持桌面通知" });
    expect(FakeNotification.created).toEqual([]);
    FakeNotification.supported = true;
  });

  test("没有回执：超时回失败（不把 IPC 挂死）", async () => {
    FakeNotification.created = [];
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { host, call } = fakeHost();
    const window = fakeWindow();
    installNotificationBridge(host, window);
    const pending = call(OWN_EVENT, REQUEST);
    await vi.advanceTimersByTimeAsync(NOTIFICATION_REPLY_TIMEOUT_MS + 1);
    const reply = await pending;
    expect(reply).toMatchObject({ ok: false });
    expect(reply).toHaveProperty("reason", expect.stringContaining("没有回执"));
  });

  test("收尾：关掉还活着的通知", async () => {
    FakeNotification.created = [];
    const { host, call } = fakeHost();
    const window = fakeWindow();
    const dispose = installNotificationBridge(host, window);
    void call(OWN_EVENT, REQUEST);
    const notification = FakeNotification.created[0];
    if (notification === undefined) throw new Error("应该构造了一条通知");
    dispose();
    expect(notification.closed).toBe(true);
  });
});
