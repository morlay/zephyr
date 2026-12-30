// 系统通知的主进程桥：渲染进程经 preload 的 `__DSH_NOTIFICATIONS__` 调过来，由主进程用 Electron
// `Notification` 弹。
//
// 为什么不让渲染进程直接用 HTML5 `Notification`：Electron 42+ 的 macOS 通知走 UNNotification，
// 未签名的应用（含 `desktop dev` 用的 Electron 二进制）或未获系统允许的通知不会显示；HTML5 那边
// 既不抛错、也拿不到原因（只有无声的 `error` 事件）。主进程 `Notification` 能收到 `show` / `failed`
// 事件，失败原因可以回给渲染侧——「失败不许静默」靠的就是这一跳。签名要求与做法见
// `zephyr-desktop-bundle` 的打包链设计（ad-hoc 签名）。
import { randomUUID } from "node:crypto";
import type { ElectronLike, ElectronNotification } from "./electron-like.ts";
import { DESKTOP_IPC } from "./ipc.ts";
import { senderIdOf } from "./ipc-owner.ts";
import { messageOf, recordArgOf, stringOf } from "./shape.ts";

/** `show` 的回执：弹出来了、还是没弹出来与原因。 */
export interface NotificationShowReply {
  readonly ok: boolean;
  readonly reason?: string;
  /** 通知 id：`notificationClicked` 推送用它配对渲染侧的回调。 */
  readonly id: string;
}

/** 主进程等 `show` / `failed` 的上限：拿不到回执也要给渲染侧一个结果，不能把 IPC 挂死。 */
export const NOTIFICATION_REPLY_TIMEOUT_MS = 5_000;

/** 桥用到的 Electron 面（与 `storage.ts` 一样只取用到的成员）。 */
export type NotificationHost = Pick<ElectronLike, "ipcMain" | "Notification">;

/** 桥用到的窗口面。 */
export interface NotificationWindow {
  readonly webContents: { send(channel: string, ...args: unknown[]): void };
  owns(senderId: number): boolean;
}

/**
 * 通知请求的参数（IPC 入参没有静态类型，一律校验）。
 * @param args - IPC 的参数。
 * @returns 标题与正文。
 * @throws 缺字段或不是字符串。
 */
function notificationRequestOf(args: readonly unknown[]): {
  readonly title: string;
  readonly body: string;
} {
  const input = recordArgOf(args, 0, "notificationShow");
  const title = stringOf(input, "title");
  const body = stringOf(input, "body");
  if (title === undefined || body === undefined) {
    throw new TypeError("[shell] notificationShow 需要 { title, body } 都是字符串");
  }
  return { title, body };
}

/**
 * 装系统通知桥：`notificationShow` 一条请求 + `notificationClicked` 推送。
 *
 * 准入与目录选择器同一条判据：**只有本窗口的 renderer 能弹**。
 * @param host - electron 面（`ipcMain` 与 `Notification`）。
 * @param window - 本窗口。
 * @returns 关窗时的清理函数。
 */
export function installNotificationBridge(
  host: NotificationHost,
  window: NotificationWindow,
): () => void {
  const live = new Map<string, ElectronNotification>();
  host.ipcMain.handle(
    DESKTOP_IPC.notificationShow,
    async (event, ...args: unknown[]): Promise<NotificationShowReply> => {
      const senderId = senderIdOf(event);
      if (senderId === undefined || !window.owns(senderId)) {
        return { ok: false, reason: "不是本窗口的请求", id: "" };
      }
      const request = notificationRequestOf(args);
      const id = randomUUID();
      if (!host.Notification.isSupported()) {
        return { ok: false, reason: "这个系统不支持桌面通知", id };
      }
      const notification = new host.Notification({ title: request.title, body: request.body });
      live.set(id, notification);
      return await new Promise<NotificationShowReply>((resolve) => {
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = (reply: { readonly ok: boolean; readonly reason?: string }): void => {
          if (settled) return;
          settled = true;
          if (timer !== undefined) clearTimeout(timer);
          resolve({ ...reply, id });
        };
        timer = setTimeout(() => {
          finish({
            ok: false,
            reason: `系统没有回执（等了 ${String(NOTIFICATION_REPLY_TIMEOUT_MS)}ms）`,
          });
        }, NOTIFICATION_REPLY_TIMEOUT_MS);
        notification.on("show", () => {
          finish({ ok: true });
        });
        notification.on("failed", (_event: unknown, error: unknown) => {
          finish({ ok: false, reason: messageOf(error) });
        });
        notification.on("click", () => {
          live.delete(id);
          window.webContents.send(DESKTOP_IPC.notificationClicked, id);
        });
        notification.on("close", () => {
          live.delete(id);
        });
        try {
          notification.show();
        } catch (cause: unknown) {
          finish({ ok: false, reason: messageOf(cause) });
        }
      });
    },
  );
  return () => {
    for (const notification of live.values()) notification.close();
    live.clear();
  };
}
