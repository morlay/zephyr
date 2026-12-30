// 系统通知：桌面形态走主进程桥（`__DSH_NOTIFICATIONS__`，Electron `Notification`），浏览器走 Web Notifications。
//
// 这个类只管三件事：读权限、请求权限（只能由用户手势调，浏览器会拒）、弹一条系统通知并把结果交回调用方
// （弹出来了 / 没弹 / 失败原因）。什么时候弹、弹什么、去重全在 `NotificationsStore`。
//
// 为什么桌面形态要绕主进程：Electron 42+ 的 macOS 通知走 UNNotification，未签名的应用或未获系统允许时
// 渲染进程的 HTML5 `new Notification()` 既不抛错也拿不到原因（只有无声的 `error` 事件）；主进程
// `Notification` 能收到 `show` / `failed`，失败原因才能被记下来（不静默失败）。
import { Injectable } from "@morlay/zephyr";

/** 系统通知的权限态：比 `Notification.permission` 多一档「这个环境没有这套 API」。 */
export type NotificationPermissionState = "unsupported" | "default" | "granted" | "denied";

/** `Notification` 构造器在本包用到的那一面（测试 stub 也按这一面写）。 */
export interface NotificationCtor {
  /** 当前权限（`Notification.permission`）。 */
  readonly permission: NotificationPermission;
  /** 请求权限（浏览器要求调用发生在用户手势里）。 */
  requestPermission(): Promise<NotificationPermission>;
  /** 弹一条系统通知。 */
  new (title: string, options?: { readonly body?: string }): NotificationHandle;
}

/** 一条弹出来的系统通知在本包用到的那一面。 */
export interface NotificationHandle {
  /**
   * 订通知上的事件（只订 `click` / `close` / `show` / `error`）。
   * @param type - 事件名。
   * @param listener - 回调。
   */
  addEventListener(type: "click" | "close" | "show" | "error", listener: () => void): void;
}

/** 一次 `show` 的结果：弹出来了、没弹（未授权 / 环境不支持，不算错）、或失败（带原因）。 */
export interface SystemNotificationResult {
  readonly shown: boolean;
  /** 只有真的失败才有：没弹出来的原因（未授权 / 环境不支持时不填）。 */
  readonly reason?: string;
}

/** 桌面桥 `show` 的回执（主进程给：有没有弹出来、原因、通知 id）。 */
export interface DesktopNotificationReply {
  readonly ok: boolean;
  readonly reason?: string;
  /** 通知 id：`onClick` 推送按它配渲染侧的回调。 */
  readonly id?: string;
}

/** 桌面壳经 preload 暴露的系统通知桥（`globalThis.__DSH_NOTIFICATIONS__`）。 */
export interface DesktopNotificationBridge {
  /** 让主进程弹一条通知（resolve 主进程的回执；形状在 `replyOf` 里校验）。 */
  show(input: { readonly title: string; readonly body: string }): Promise<unknown>;
  /**
   * 订「用户点了通知」。
   * @param listener - 收到通知 id。
   * @returns 退订函数。
   */
  onClick(listener: (id: string) => void): () => void;
}

/** 桥在全局上的名字（桌面壳 `preload.ts` 暴露，两边按这一个名字认）。 */
const DESKTOP_BRIDGE_KEY = "__DSH_NOTIFICATIONS__";

/** 浏览器路径等 `show` / `error` 事件的上限：老浏览器不派发事件时按构造成功算，不误报。 */
const CONFIRM_TIMEOUT_MS = 1_500;

/** 浏览器里一条已弹出的通知最多留多久引用（保底：用户不点、也不 close 时别一直攒着）。 */
const SHOWN_RETENTION_MS = 60_000;

/**
 * 值是不是一张表（`Reflect.get` 读出来的东西都要判一次）。
 * @param value - 候选值。
 * @returns 是不是非数组对象。
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 失败原因：`Error` 取 message，其它直接转字符串。
 * @param cause - 抓到的错误。
 * @returns 一句可显示的原因。
 */
function reasonOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * 值是不是 `Notification` 构造器。
 * @param value - 候选值（`globalThis` 上读到的那个属性）。
 * @returns 是构造器为 true。
 */
function isNotificationCtor(value: unknown): value is NotificationCtor {
  return typeof value === "function";
}

/**
 * 当前环境的 `Notification` 构造器。
 * @returns 构造器；环境没有这套 API 时 `undefined`。
 */
function notificationCtor(): NotificationCtor | undefined {
  const candidate: unknown = Reflect.get(globalThis, "Notification");
  return isNotificationCtor(candidate) ? candidate : undefined;
}

/**
 * 桌面通知桥（没有桌面壳时 `undefined`）。
 * @returns 桥；不在桌面壳里时 `undefined`。
 */
function desktopBridgeOf(): DesktopNotificationBridge | undefined {
  const candidate: unknown = Reflect.get(globalThis, DESKTOP_BRIDGE_KEY);
  if (!isRecord(candidate)) return undefined;
  const show: unknown = Reflect.get(candidate, "show");
  const onClick: unknown = Reflect.get(candidate, "onClick");
  if (typeof show !== "function" || typeof onClick !== "function") return undefined;
  return {
    show: async (input) => {
      const reply: unknown = await Reflect.apply(show, candidate, [input]);
      return reply;
    },
    onClick: (listener) => {
      const dispose: unknown = Reflect.apply(onClick, candidate, [listener]);
      return typeof dispose === "function"
        ? () => {
            Reflect.apply(dispose, candidate, []);
          }
        : () => {};
    },
  };
}

/**
 * 主进程回执的形状（IPC 回来的是 `unknown`，按结构判一次）。
 * @param value - `bridge.show` 的结果。
 * @returns 回执；形状不对时 `undefined`。
 */
function replyOf(value: unknown): DesktopNotificationReply | undefined {
  if (!isRecord(value)) return undefined;
  const ok: unknown = Reflect.get(value, "ok");
  if (typeof ok !== "boolean") return undefined;
  const reason: unknown = Reflect.get(value, "reason");
  const id: unknown = Reflect.get(value, "id");
  return {
    ok,
    ...(typeof reason === "string" ? { reason } : {}),
    ...(typeof id === "string" ? { id } : {}),
  };
}

/**
 * 等浏览器把这条通知「显示出来了（`show`）」还是「拒绝了（`error`）」。
 * 超时按成功算：构造没抛错、浏览器又不派事件（老实现）时不能误报失败。
 * @param handle - 刚构造出来的通知。
 * @returns 结果（`error` 时带一句原因）。
 */
function shownOrErrorOf(handle: NotificationHandle): Promise<SystemNotificationResult> {
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: SystemNotificationResult): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve(result);
    };
    timer = setTimeout(() => {
      finish({ shown: true });
    }, CONFIRM_TIMEOUT_MS);
    handle.addEventListener("show", () => {
      finish({ shown: true });
    });
    handle.addEventListener("error", () => {
      finish({
        shown: false,
        reason: "浏览器拒绝了这条通知（系统或浏览器的通知设置可能关着）",
      });
    });
  });
}

@Injectable()
export class SystemNotifications {
  /** 桌面桥的通知 id → 点击回调（点通知后按 id 找回来）。 */
  private readonly clicks = new Map<string, () => void>();

  /** 桥的点击订阅只挂一次（同一个全局桥被多次 `show` 复用）。 */
  private bridgeSubscribed = false;

  /**
   * 已弹出、还留着引用的浏览器通知。
   *
   * **必须留引用**：Chrome 在 Notification 对象被 GC 时会把已经弹出的通知一起收掉（表现是授权了也不弹或闪一下）。
   * 用户点了 / 通知关了 / 被拒了 / 到了保留上限才删。
   */
  private readonly shown = new Set<NotificationHandle>();

  /**
   * 现在的权限态。
   * @returns 权限态；环境没有 `Notification` 时是 `unsupported`。
   */
  permission(): NotificationPermissionState {
    const ctor = notificationCtor();
    return ctor === undefined ? "unsupported" : ctor.permission;
  }

  /**
   * 请求权限（要用户手势）。已授权时不重复请求。
   * @returns 请求之后的权限态。
   */
  async request(): Promise<NotificationPermissionState> {
    const ctor = notificationCtor();
    if (ctor === undefined) return "unsupported";
    if (ctor.permission === "granted") return "granted";
    try {
      return await ctor.requestPermission();
    } catch {
      // 非手势调用会被浏览器拒：把当下真实权限回给调用方，界面按它显示，不假装授权成功。
      return this.permission();
    }
  }

  /**
   * 弹一条系统通知：桌面壳里走主进程桥（拿得到失败原因），浏览器里走 Web Notifications。
   * @param title - 标题。
   * @param body - 正文。
   * @param onClick - 用户点了这条通知（调用方负责聚焦窗口与打开面板）。
   * @returns 结果（弹出来了 / 没弹 / 失败原因）。
   */
  async show(title: string, body: string, onClick: () => void): Promise<SystemNotificationResult> {
    const bridge = desktopBridgeOf();
    if (bridge !== undefined) return await this.showOnDesktop(bridge, title, body, onClick);
    return await this.showInBrowser(title, body, onClick);
  }

  // 桌面形态：主进程 `Notification`。**不看渲染进程的 `Notification.permission`**——Electron 里那个值是
  // 假的（未系统授权也能说 granted），真正算数的是主进程的 `show` / `failed` 回执。
  private async showOnDesktop(
    bridge: DesktopNotificationBridge,
    title: string,
    body: string,
    onClick: () => void,
  ): Promise<SystemNotificationResult> {
    try {
      this.subscribeClicks(bridge);
      const reply = replyOf(await bridge.show({ title, body }));
      if (reply === undefined) return { shown: false, reason: "桌面通知桥回的形状不对" };
      if (!reply.ok) return { shown: false, reason: reply.reason ?? "系统没有说明原因" };
      if (reply.id !== undefined) this.clicks.set(reply.id, onClick);
      return { shown: true };
    } catch (cause: unknown) {
      return { shown: false, reason: reasonOf(cause) };
    }
  }

  private subscribeClicks(bridge: DesktopNotificationBridge): void {
    if (this.bridgeSubscribed) return;
    this.bridgeSubscribed = true;
    bridge.onClick((id) => {
      const onClick = this.clicks.get(id);
      if (onClick === undefined) return;
      this.clicks.delete(id);
      onClick();
    });
  }

  // 浏览器：Web Notifications。构造抛错（非安全上下文 / 策略禁止）与 `error` 事件（系统或浏览器
  // 的通知设置关着）都要把原因回给调用方——否则「权限显示已开启、通知却不弹」只能靠猜。
  private async showInBrowser(
    title: string,
    body: string,
    onClick: () => void,
  ): Promise<SystemNotificationResult> {
    const ctor = notificationCtor();
    if (ctor === undefined || ctor.permission !== "granted") return { shown: false };
    let notification: NotificationHandle;
    try {
      notification = new ctor(title, { body });
    } catch (cause: unknown) {
      return { shown: false, reason: reasonOf(cause) };
    }
    this.shown.add(notification);
    const keep = setTimeout(() => {
      this.shown.delete(notification);
    }, SHOWN_RETENTION_MS);
    const release = (): void => {
      clearTimeout(keep);
      this.shown.delete(notification);
    };
    notification.addEventListener("click", () => {
      release();
      globalThis.focus();
      onClick();
    });
    notification.addEventListener("close", release);
    notification.addEventListener("error", release);
    const result = await shownOrErrorOf(notification);
    if (!result.shown) release();
    return result;
  }
}
