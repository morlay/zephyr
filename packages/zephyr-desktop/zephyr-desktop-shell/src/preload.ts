// 渲染进程的桥：**只暴露桌面独有的能力**（目录选择器 + 平台标记），不碰 node。
import { contextBridge, ipcRenderer } from "electron";
import { markDocument } from "./document-marks.ts";
import { DESKTOP_IPC } from "./ipc.ts";
import { stringOf } from "./shape.ts";
import { storageBridgeOf } from "./storage-bridge.ts";

/**
 * 目录选择器的返回值（IPC 回来的是 `unknown`：取消时是 `null`）。
 * @param value - `ipcRenderer.invoke` 的结果。
 * @returns 路径，或 `null`。
 * @throws 既不是字符串也不是 `null`（主进程回的形态变了）。
 */
function pickedPathOf(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  throw new TypeError(`[shell] directoryPick 回的不是路径（拿到 ${typeof value}）`);
}

/**
 * 通知请求的入参（页面侧传 `unknown`：preload 不信任页面，校验后再递给主进程）。
 * @param value - 页面传进来的东西。
 * @returns 标题与正文。
 * @throws 缺字段或不是字符串。
 */
function notificationInputOf(value: unknown): {
  readonly title: string;
  readonly body: string;
} {
  const title = stringOf(value, "title");
  const body = stringOf(value, "body");
  if (title === undefined || body === undefined) {
    throw new TypeError("[shell] notification.show 需要 { title, body } 都是字符串");
  }
  return { title, body };
}
contextBridge.exposeInMainWorld("__DSH_DIRECTORY_PICKER__", {
  pick: async (): Promise<string | null> =>
    pickedPathOf(await ipcRenderer.invoke(DESKTOP_IPC.directoryPick)),
});

// `__DSH_STORAGE__`：storage 代理的落盘后端（同步面在页面侧，见 `@morlay/zephyr-app/ui` 的
// `installStorageShim`）。它**只转发**：键按 appId 分桶、write 立刻改内存、去抖落盘、失败不回滚
// 全在主进程（`storage.ts`）。消费方是页面侧的 `desktopStorageBackend()`（`./storage-backend`）。
contextBridge.exposeInMainWorld("__DSH_STORAGE__", storageBridgeOf(ipcRenderer));

// `__DSH_NOTIFICATIONS__`：系统通知的主进程桥（消费方是 `@morlay/notifications` 的 `SystemNotifications`）。
// **只转发**：准入与 Electron `Notification` 的 `show` / `failed` 回执都在主进程（`notifications.ts`）。
contextBridge.exposeInMainWorld("__DSH_NOTIFICATIONS__", {
  show: (input: unknown): Promise<unknown> =>
    ipcRenderer.invoke(DESKTOP_IPC.notificationShow, notificationInputOf(input)),
  onClick: (listener: (id: string) => void): (() => void) => {
    const handler = (_event: unknown, id: unknown): void => {
      if (typeof id === "string") listener(id);
    };
    ipcRenderer.on(DESKTOP_IPC.notificationClicked, handler);
    return () => {
      ipcRenderer.off(DESKTOP_IPC.notificationClicked, handler);
    };
  },
});

// `dshDesktop`：上游 client 行（`@deepseek-ai/dsh-client-shortcuts`）在 desktop 运行时要求的桥。
// 缺 `shortcuts` 时那一行**构造失败**，所以这张面是桌面形态的必需项，不是可选装饰。
contextBridge.exposeInMainWorld("dshDesktop", {
  protocolVersion: 1,
  shortcuts: {
    get: (definitions: unknown) => ipcRenderer.invoke(DESKTOP_IPC.shortcutsGet, definitions),
    edit: (edit: unknown, revision: unknown) =>
      ipcRenderer.invoke(DESKTOP_IPC.shortcutsEdit, edit, revision),
    recording: (active: boolean) => ipcRenderer.invoke(DESKTOP_IPC.shortcutsRecording, active),
    subscribe: (listener: (snapshot: unknown) => void): (() => void) => {
      const handler = (_event: unknown, snapshot: unknown): void => listener(snapshot);
      ipcRenderer.on(DESKTOP_IPC.shortcutsChanged, handler);
      return () => {
        ipcRenderer.off(DESKTOP_IPC.shortcutsChanged, handler);
      };
    },
  },
  keyboard: {
    subscribe: (listener: (input: unknown) => void): (() => void) => {
      const handler = (_event: unknown, input: unknown): void => listener(input);
      ipcRenderer.on(DESKTOP_IPC.shortcutsInput, handler);
      return () => {
        ipcRenderer.off(DESKTOP_IPC.shortcutsInput, handler);
      };
    },
    closeWindow: (revision: unknown) =>
      ipcRenderer.invoke(DESKTOP_IPC.shortcutsCloseWindow, revision),
  },
  // 上游 `ui-sidebar-browser` 的 Electron 形态读这张面（`carrier.browser`）：有它就在渲染进程里挂
  // `<webview>`，没有就退回 iframe。**只转发**：分区批准、权限与开窗裁决全在主进程（`browser-bridge.ts`）。
  browser: {
    acquire: (workspace: string) => ipcRenderer.invoke(DESKTOP_IPC.browserAcquire, workspace),
    release: (lease: string) => ipcRenderer.invoke(DESKTOP_IPC.browserRelease, lease),
    onOpenRequested: (lease: string, listener: (url: string) => void): (() => void) => {
      const handler = (_event: unknown, request: unknown): void => {
        // 只认自己的 lease：主进程按窗口推，同一个窗口里可能有多块面板。
        if (stringOf(request, "lease") !== lease) return;
        const url = stringOf(request, "url");
        if (url !== undefined) listener(url);
      };
      ipcRenderer.on(DESKTOP_IPC.browserOpenRequested, handler);
      return () => {
        ipcRenderer.off(DESKTOP_IPC.browserOpenRequested, handler);
      };
    },
  },
});

if (typeof document !== "undefined") {
  if (document.documentElement !== null) {
    markDocument(document, process.platform);
  } else {
    document.addEventListener("DOMContentLoaded", () => markDocument(document, process.platform));
  }
}
