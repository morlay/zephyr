// 上游 `ui-sidebar-browser` 的 Electron 形态要的宿主侧实现：`DesktopBrowserBridge`。
//
// **为什么不是我们自己画地址栏**：上游 `@deepseek-ai/dsh-client-ui-sidebar-browser` 的 client 半已经带
// 地址栏、导航、历史、持久化、多语言与 tab 注册（`IframeImpl` 与 `ElectronWebViewImpl` 两条实现）。
// 它的 `apply()` 在 host 侧是空的，唯一要宿主给的就是这份 bridge：批一块 session 分区、转发 guest 的开窗请求。
// 所以这里**只做它要的那两块**，多写一行就多一套会漂的判据（[ADR](../../.agents/adrs/20261209-桌面浏览器复用上游实现.md)）。
//
// 安全面也在这个文件里收口（`<webview>` 一开，渲染进程就有造 guest 的能力）：
// - `will-attach-webview`：分区必须是本文件批准过的，webPreferences 强制收紧（无 preload、无 node、sandbox）；
// - guest 的权限一律拒；`window.open` 一律拒，转成 `onOpenRequested` 交给上游在侧栏里开新 tab。
import { createHash, randomUUID } from "node:crypto";
import type { ElectronLike, ElectronWebContents } from "./electron-like.ts";
import { DESKTOP_IPC } from "./ipc.ts";
import { senderIdOf, type InvokeEventLike } from "./ipc-owner.ts";
import { isRecord, stringArgOf } from "./shape.ts";

/** 一份 lease 批准下来的东西（上游 `DesktopBrowserReservation` 的同形：lease + partition）。 */
export interface BrowserReservation {
  readonly lease: string;
  readonly partition: string;
}

/** 分区前缀：只有这个前缀的 `<webview>` 才许挂（`will-attach-webview` 的准入）。 */
export const BROWSER_PARTITION_PREFIX = "persist:zephyr-browser-";

/**
 * 一个 workspace 对应的分区名。
 *
 * **按 workspace 分而不是全局一个**：上游把「同一工作区的浏览器状态」当作一个账号（cookie / storage 跟着走），
 * 无归属的会话给它自己的 `session:<id>`——两个不相干的工作区不该共享登录态。
 * @param workspace - 上游 `browserWorkspace()` 算出来的键（`cwd:<路径>` 或 `session:<id>`）。
 * @returns 分区名。
 */
export function browserPartitionOf(workspace: string): string {
  const digest = createHash("sha256").update(workspace).digest("hex").slice(0, 12);
  return BROWSER_PARTITION_PREFIX + digest;
}

/**
 * 批准的 lease 台账（纯逻辑，单测直接跑它）。
 *
 * 只记「哪条 lease 是谁批的、落在哪个分区」：分区与 lease 的对应关系是 `will-attach-webview` 唯一的准入依据。
 */
export class BrowserLeases {
  private readonly byLease = new Map<
    string,
    { readonly partition: string; readonly senderId: number }
  >();

  /**
   * 批一条 lease。
   * @param senderId - 发起方的 webContents id（只有它能用这条 lease）。
   * @param workspace - 存储账号键。
   * @returns lease 与分区。
   */
  acquire(senderId: number, workspace: string): BrowserReservation {
    const lease = randomUUID();
    const partition = browserPartitionOf(workspace);
    this.byLease.set(lease, { partition, senderId });
    return { lease, partition };
  }

  /**
   * 收回一条 lease。
   * @param senderId - 发起方。
   * @param lease - 要收回的那条。
   * @returns 收回了没有（不是自己的、或不存在的都不动）。
   */
  release(senderId: number, lease: string): boolean {
    const entry = this.byLease.get(lease);
    if (entry === undefined || entry.senderId !== senderId) return false;
    this.byLease.delete(lease);
    return true;
  }

  /**
   * 这条 lease 批准的分区（`<webview>` 挂载时的准入依据）。
   * @param lease - lease id。
   * @returns 分区名，或 `undefined`（没批过）。
   */
  partitionOf(lease: string): string | undefined {
    return this.byLease.get(lease)?.partition;
  }

  /**
   * 这个窗口批准过的全部分区（关窗时按它们清权限处理器）。
   * @returns 分区名列表（去重）。
   */
  partitions(): readonly string[] {
    return [...new Set([...this.byLease.values()].map((entry) => entry.partition))];
  }

  /** 清空（关窗）。 */
  clear(): void {
    this.byLease.clear();
  }
}

/**
 * `<webview>` 挂载前的准入：分区必须是批准过的、`src` 必须是上游的引导文档。
 *
 * 上游 `ElectronWebviewPresentation.createElement` 写的是 `about:blank#<lease>` 与 `partition=<reservation.partition>`；
 * 两条对不上就说明有人手写了 `<webview>`，拒掉（返回原因，调用方据此 `preventDefault`）。
 * @param input - 挂载参数（`will-attach-webview` 的 `params`）。
 * @param leases - 本窗口的台账。
 * @returns `undefined` 表示放行，否则是拒绝原因。
 */
export function webviewAttachRefusalOf(
  input: { readonly partition: unknown; readonly src: unknown },
  leases: BrowserLeases,
): string | undefined {
  const partition = typeof input.partition === "string" ? input.partition : "";
  if (!partition.startsWith(BROWSER_PARTITION_PREFIX)) return "分区不是本进程批准的";
  if (!leases.partitions().includes(partition)) return "分区没有对应的 lease";
  const src = typeof input.src === "string" ? input.src : "";
  if (!src.startsWith("about:blank")) return "引导文档不是 about:blank";
  return undefined;
}

/**
 * guest 的 `window.open` 该不该放行：**一律不放**，转成 `onOpenRequested`。
 *
 * 上游收到之后在侧栏里开新 tab（`BrowserController.openRequested`）；面板自己不开第二扇窗——
 * 「谁能开网页」必须只有一处判据。
 * @param url - guest 请求打开的地址。
 * @returns 要不要交给渲染侧（只有 http/https 交，其余静默丢）。
 */
export function openRequestForwarded(url: string): boolean {
  try {
    const protocol = new URL(url).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** 一条待转发的开窗请求（主进程 → 渲染进程）。 */
export interface BrowserOpenRequested {
  readonly lease: string;
  readonly url: string;
}

/**
 * 装 bridge 的 IPC 面：`acquire` / `release` 两条请求，加一条「guest 要开窗」的推送。
 *
 * 准入与目录选择器同一条判据：**只有本窗口的 renderer 能发**。
 * @param electron - electron 模块面。
 * @param window - 本窗口。
 * @param leases - 本窗口的台账。
 * @returns 关窗时的清理函数。
 */
export function installBrowserBridge(
  electron: ElectronLike,
  window: { readonly webContents: ElectronWebContents; owns(senderId: number): boolean },
  leases: BrowserLeases,
): () => void {
  const owned = (event: InvokeEventLike): boolean => {
    const senderId = senderIdOf(event);
    return senderId !== undefined && window.owns(senderId);
  };
  electron.ipcMain.handle(DESKTOP_IPC.browserAcquire, async (event, ...args: unknown[]) => {
    if (!owned(event)) return { ok: false, reason: "不是本窗口的请求" };
    const senderId = senderIdOf(event);
    if (senderId === undefined) return { ok: false, reason: "不是本窗口的请求" };
    const reservation = leases.acquire(senderId, stringArgOf(args, 0, "acquire"));
    return { ok: true, lease: reservation.lease, partition: reservation.partition };
  });
  electron.ipcMain.handle(DESKTOP_IPC.browserRelease, async (event, ...args: unknown[]) => {
    const senderId = senderIdOf(event);
    if (!owned(event) || senderId === undefined) return false;
    return leases.release(senderId, stringArgOf(args, 0, "release"));
  });
  return () => {
    leases.clear();
  };
}

/**
 * 一个 guest 的 lease：上游写在 `<webview>` 的 `src` 上（`about:blank#<lease>`）。
 * @param url - guest 的地址。
 * @returns lease，或 `undefined`（不是我们的引导文档）。
 */
export function leaseOfGuestUrl(url: string): string | undefined {
  const hash = url.indexOf("#");
  return hash < 0 ? undefined : url.slice(hash + 1);
}

/**
 * 收紧一个 guest 的权限面：权限全拒、开窗全拒并转成 `onOpenRequested`。
 *
 * 判据只有一处（这里）：面板里的页面拿不到摄像头 / 麦克风 / 通知 / 地理位置，也开不出第二块原生容器。
 * @param electron - electron 模块面。
 * @param guest - guest 的 webContents。
 * @param send - 把开窗请求推给渲染侧。
 */
export function hardenGuest(
  electron: ElectronLike,
  guest: ElectronWebContents,
  send: (request: BrowserOpenRequested) => void,
): void {
  guest.setWindowOpenHandler((details) => {
    const lease = leaseOfGuestUrl(guest.getURL());
    if (lease !== undefined && openRequestForwarded(details.url)) send({ lease, url: details.url });
    return { action: "deny" };
  });
  const session = electron.session.fromPartition(guest.getPartition());
  session.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  session.setPermissionCheckHandler(() => false);
}

/**
 * 判断一个值像不像 guest 的 webContents（`web-contents-created` 的回调参数是 `unknown`）。
 * @param value - 事件回调里的第二参。
 * @returns 能不能当 guest 用。
 */
export function isGuestContents(value: unknown): value is ElectronWebContents {
  if (!isRecord(value)) return false;
  return value["getType"] !== undefined && value["getURL"] !== undefined;
}
