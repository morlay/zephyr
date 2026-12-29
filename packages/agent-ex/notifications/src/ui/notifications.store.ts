// 通知的读面与写面：缓存条目列表（未答 / 未读优先、时间倒序）、算未读计数、把新出现的项弹成系统通知。
//
// wire 面是 `NotificationsApi`（REST，`/api/notifications/v1`）：这里只做排序、去重、刷新与系统通知。
// 轮询由 `NotificationsPoller` 那一行起（store 自己不认定时器：用例不必跟计时器打交道）。
import { inject, Injectable } from "@morlay/zephyr";
import { Router } from "@morlay/zephyr-ui/contract";
import type {
  ApprovalDecision,
  ApprovalNotificationItem,
  NotificationItem,
  NotificationsListValue,
} from "@morlay/notifications/endpoint";
import { NotificationsApi } from "./notifications.api.ts";
import {
  NotificationsLocales,
  type NotificationsTranslate,
} from "./notifications-locales.contribution.ts";
import { PANEL_PATH } from "./notifications.panel.ts";
import { SystemNotifications, type NotificationPermissionState } from "./system-notifications.ts";
import {
  messageOf,
  type NotificationAnswerItem,
  type NotificationsSnapshot,
  type NotificationsStoreFace,
} from "./view-props.ts";

/** 一条要弹成系统通知的东西：新出现的待答条目。 */
interface Announcement {
  readonly title: string;
  readonly body: string;
}

/**
 * 一条条目在列表里的位次：待答 / 待批且未读 0、待答 / 待批或未读 1、其余 2。
 * @param item - 通知条目（两种 kind 同一个口径）。
 * @returns 位次（小的在前）。
 */
function rankOf(item: NotificationItem): number {
  if (item.state === "pending" && !item.read) return 0;
  if (item.state === "pending" || !item.read) return 1;
  return 2;
}

/**
 * 列表顺序：未答 / 未读优先，同档按时间倒序（新的在前）。
 * @param items - 宿主给的列表（不就地改）。
 * @returns 排好序的新数组。
 */
export function sortNotifications(items: readonly NotificationItem[]): readonly NotificationItem[] {
  return items.toSorted(
    (left, right) => rankOf(left) - rankOf(right) || right.createdAt - left.createdAt,
  );
}

/**
 * 未读计数（侧栏徽标上的那个数）：未读条目数（两种 kind 同一个口径）。
 * @param snapshot - 列表快照。
 * @returns 计数。
 */
export function unreadCountOf(snapshot: NotificationsSnapshot): number {
  return snapshot.items.filter((item) => !item.read).length;
}

/**
 * 一条条目的摘要：提问是第一题的题目（多题时带上题数），审批是工具名。
 * @param item - 通知条目。
 * @param t - 翻译座。
 * @returns 一行摘要。
 */
export function summaryOf(item: NotificationItem, t: NotificationsTranslate): string {
  if (item.kind === "approval") return item.toolName;
  const first = item.questions[0]?.question ?? "";
  if (item.questions.length <= 1) return first;
  return `${first} +${String(item.questions.length - 1)} ${t("questions")}`;
}

@Injectable()
export class NotificationsStore implements NotificationsStoreFace {
  private readonly api = inject(NotificationsApi);

  private readonly system = inject(SystemNotifications);

  private readonly locales = inject(NotificationsLocales);

  /** 路由行的对外面（可选：不装路由行时点了系统通知就只聚焦窗口，不切页面）。 */
  private readonly router = inject.optional(Router);

  private readonly listeners = new Set<() => void>();

  /** 已经提示过的条目（同一个 id 不重复弹系统通知：状态变化不改 id）。 */
  private readonly announced = new Set<string>();

  private state: NotificationsSnapshot = { items: [], loaded: false };

  snapshot(): NotificationsSnapshot {
    return this.state;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** 未读计数（读同一份快照，与徽标同一个口径）。 */
  unreadCount(): number {
    return unreadCountOf(this.state);
  }

  permission(): NotificationPermissionState {
    return this.system.permission();
  }

  /** 上一次系统通知失败的原因（未授权 / 环境不支持不算失败，是 `undefined`）。 */
  lastSystemNotificationError(): string | undefined {
    return this.state.systemError;
  }

  async requestPermission(): Promise<void> {
    await this.system.request();
    // 权限是外部状态，不在快照里：发一次变化让界面重读它（按钮 / 提示跟着变）。
    this.notify();
  }

  // 拉一次列表：排序 → 找新出现的项 → 登记去重 → 发布快照 → 弹系统通知。
  // 读失败保留上一次的数据并记下原因（不抛：调用方是轮询，抛了就变成未处理拒绝）。
  async refresh(): Promise<void> {
    let value: NotificationsListValue;
    try {
      value = (await this.api.list()).body;
    } catch (cause: unknown) {
      this.publish({ ...this.state, error: messageOf(cause) });
      return;
    }
    const items = sortNotifications(value.items);
    // 第一次拿到列表只登记不弹：页面刚打开时已有的待答项一次弹满屏是噪音。
    const baseline = !this.state.loaded;
    const announcements = this.collectAnnouncements(items, baseline);
    // 成功刷新清掉「读失败」，保留「系统通知失败」（那是另一件事，不随列表刷新消失）。
    this.publish({ ...this.state, items, loaded: true, error: undefined });
    // 不阻塞刷新：系统通知的回执（主进程是 IPC）慢一拍也不该拖住列表。
    for (const announcement of announcements) void this.announce(announcement);
  }

  async answer(itemId: string, answers: readonly NotificationAnswerItem[]): Promise<void> {
    await this.api.answer({ itemId, body: { answers } });
    await this.refresh();
  }

  async ignore(itemId: string): Promise<void> {
    await this.api.ignore({ itemId });
    await this.refresh();
  }

  async markRead(itemId: string): Promise<void> {
    await this.api.read({ itemId });
    await this.refresh();
  }

  // 就地决定一条挂起的审批：成功后刷新列表（条目由宿主结算、转成结果态）。
  async decideApproval(item: ApprovalNotificationItem, decision: ApprovalDecision): Promise<void> {
    await this.api.decide({ itemId: item.id, body: { decision } });
    await this.refresh();
  }

  // 登记本轮看到的条目，挑出要弹的那些：新出现的「pending 且未读」条目（两种 kind 同一个判据；
  // 首轮（`baseline`）只登记不弹；已读 / 已跳过 / 已忽略的不打扰）。
  private collectAnnouncements(
    items: readonly NotificationItem[],
    baseline: boolean,
  ): readonly Announcement[] {
    const t = this.locales.t();
    const fresh: Announcement[] = [];
    for (const item of items) {
      const isNew = !this.announced.has(item.id);
      this.announced.add(item.id);
      if (!isNew || baseline || item.read || item.state !== "pending") continue;
      fresh.push(
        item.kind === "approval"
          ? {
              title: t("systemApprovalTitle"),
              body: `${item.toolName}${item.reason === undefined ? "" : `：${item.reason}`}\n${t("session")}: ${item.sessionId}`,
            }
          : {
              title: t("systemNotificationTitle"),
              body: `${summaryOf(item, t)}\n${t("session")}: ${item.sessionId}`,
            },
      );
    }
    return fresh;
  }

  // 弹一条系统通知；用户点了就打开通知面板（推地址，路由行切 main 那一格）。
  // 失败不静默：没弹出来（且有原因）就记下并告警，用例与真机都能看出是链路哪一段断的。
  private async announce(announcement: Announcement): Promise<void> {
    try {
      const result = await this.system.show(announcement.title, announcement.body, () => {
        this.openPanel();
      });
      if (result.shown) {
        this.clearSystemError();
        return;
      }
      // 没有原因 = 未授权 / 环境不支持：正常不弹，不是错误。
      if (result.reason !== undefined) this.recordSystemError(result.reason);
    } catch (cause: unknown) {
      this.recordSystemError(messageOf(cause));
    }
  }

  // 记一次系统通知失败：进快照（面板据此重渲染并显示一行原因），同时 `console.warn`（开发者模式下落进壳的日志）。
  private recordSystemError(reason: string): void {
    console.warn(`[notifications] 系统通知没有弹出来：${reason}`);
    this.publish({ ...this.state, systemError: reason });
  }

  // 成功弹出一条之后清掉上一次的失败原因（「上次没有弹出来」不再成立）；没有就不动快照。
  private clearSystemError(): void {
    if (this.state.systemError === undefined) return;
    this.publish({ ...this.state, systemError: undefined });
  }

  private openPanel(): void {
    this.router?.push(PANEL_PATH);
  }

  private publish(next: NotificationsSnapshot): void {
    this.state = next;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
