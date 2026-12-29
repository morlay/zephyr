// 壳对 `electron` 的最小声明面：**壳不静态依赖 electron 的类型**（它是可选 peer，也只在 Electron 里存在）。
//
// 新增原生能力时先在这里加成员：能加到这里，就说明壳只用到了这个面。
import type { WorkArea, WindowBounds } from "./window-state.ts";

/** 一个窗口（`BrowserWindow` 的子集）。 */
export interface ElectronWindow {
  loadURL(url: string): Promise<void>;
  once(event: string, listener: () => void): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
  show(): void;
  close(): void;
  focus(): void;
  restore(): void;
  maximize(): void;
  isDestroyed(): boolean;
  isMinimized(): boolean;
  isMaximized(): boolean;
  isFocused(): boolean;
  isEnabled(): boolean;
  /** 最大化之前的矩形（关窗时存它，下次才能回到用户拖动出来的尺寸）。 */
  getNormalBounds(): WindowBounds;
  /** 这个 webContents id 是不是本窗口的（IPC 的准入判据）。 */
  owns(senderId: number): boolean;
  readonly webContents: ElectronWebContents;
}

/** `ipcMain.handle` 的事件面：`IpcMainInvokeEvent` 的子集（发起方是 `sender`，不是 `senderId`）。 */
export interface ElectronInvokeEvent {
  readonly sender: { readonly id: number };
}

/** 窗口里的渲染进程（壳只用到这几处）。 */
export interface ElectronWebContents {
  readonly id: number;
  on(event: string, listener: (...args: unknown[]) => void): void;
  /** `webview` / `browserView` / `window`：只有 guest 走 `webview` 这一支。 */
  getType(): string;
  getURL(): string;
  /** guest 所在的 session 分区（`persist:…`）。 */
  getPartition(): string;
  openDevTools(options?: { mode?: string }): void;
  send(channel: string, ...args: unknown[]): void;
  /** 录制快捷键时把菜单快捷键让给页面。 */
  setIgnoreMenuShortcuts(ignore: boolean): void;
  /** 页面要开新窗口时的裁决（壳一律拒：桌面形态只有一扇窗）。 */
  setWindowOpenHandler(
    handler: (details: { readonly url: string }) => { readonly action: string },
  ): void;
}

/** 一条系统通知（Electron 主进程 `Notification` 的壳用到的那一面）。 */
export interface ElectronNotification {
  on(event: string, listener: (...args: unknown[]) => void): this;
  show(): void;
  close(): void;
}

/** Electron 主进程 `Notification` 构造器面。 */
export interface ElectronNotificationCtor {
  new (options: { readonly title: string; readonly body: string }): ElectronNotification;
  isSupported(): boolean;
}

/** Electron 模块的最小面。 */
export interface ElectronLike {
  readonly app: {
    whenReady(): Promise<void>;
    on(event: string, listener: (...args: never[]) => void): void;
    quit(): void;
    /** 单实例锁：拿不到就说明已经有同名 userData 的实例在跑。 */
    requestSingleInstanceLock(): boolean;
    commandLine: { appendSwitch(name: string, value?: string): void };
    setPath(name: string, path: string): void;
    getPath(name: string): string;
    /** 应用名（`package.json` 的 `name`）：没有 `desktop.id` 时用它当数据目录名。 */
    getName(): string;
    disableHardwareAcceleration(): void;
    /** 重启（菜单「打开远程调试端口」用它把开关带给下一次启动）。 */
    relaunch(options?: { readonly args?: readonly string[] }): void;
  };
  readonly BrowserWindow: new (options: unknown) => ElectronWindow;
  /** session 分区：`<webview>` 的 guest 与主页面不同分区（cookie / storage 互不可见）。 */
  readonly session: {
    fromPartition(partition: string): ElectronSession;
  };
  readonly dialog: {
    showOpenDialog(
      window: unknown,
      options: unknown,
    ): Promise<{ readonly canceled: boolean; readonly filePaths: readonly string[] }>;
  };
  readonly ipcMain: {
    /**
     * 渲染进程的 invoke：发起方在 `event.sender`（`WebContents`）上，**没有 `senderId`**
     * （`IpcMainInvokeEvent` 的字段是 `frameId` / `processId` / `sender` / `senderFrame`），
     * 所以准入判据读 `event.sender.id`。
     */
    handle(
      channel: string,
      listener: (event: ElectronInvokeEvent, ...args: unknown[]) => Promise<unknown>,
    ): void;
  };
  /** 显示器：只用主屏的可用区域（窗口状态要在启动时夹回可见范围）。 */
  readonly screen: {
    getPrimaryDisplay(): { readonly workArea: WorkArea };
  };
  /** 应用菜单（产品菜单模板在 `menu.ts`）。 */
  readonly Menu: {
    buildFromTemplate(template: readonly unknown[]): unknown;
    setApplicationMenu(menu: unknown): void;
  };
  /** 剪贴板：菜单里「复制 Inspector 地址」用（地址要能粘进 Chrome DevTools）。 */
  readonly clipboard: {
    writeText(text: string): void;
  };
  /** 系统外壳：外部链接交给系统浏览器，不在应用内开无策略的窗口。 */
  readonly shell: {
    openExternal(url: string): Promise<void>;
  };
  /** 系统通知（主进程 `Notification`）：macOS 上走 UNNotification，要应用签名；失败经 `failed` 事件回执。 */
  readonly Notification: ElectronNotificationCtor;
}

/** session 分区：guest 的权限面在这里收口（`browser-bridge.ts` 的 `hardenGuest`）。 */
export interface ElectronSession {
  /** 页面请求权限（摄像头 / 麦克风 / 通知 / 地理位置…）：壳一律拒。 */
  setPermissionRequestHandler(
    handler: (contents: unknown, permission: string, callback: (granted: boolean) => void) => void,
  ): void;
  /** 同步查询权限：壳一律答「没有」。 */
  setPermissionCheckHandler(handler: (contents: unknown, permission: string) => boolean): void;
}

/** `<webview>` 挂载前的准入输入（`will-attach-webview` 的第二 / 第三参）。 */
export interface WebviewAttachPreferences {
  preload?: string;
  nodeIntegration?: boolean;
  contextIsolation?: boolean;
  sandbox?: boolean;
}

/** `<webview>` 挂载参数（`will-attach-webview` 的第三参：写的属性）。 */
export interface WebviewAttachParams {
  readonly src?: string;
  readonly partition?: string;
}
