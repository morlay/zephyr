// 视图从 store 拿的那一面（纯展示组件与容器共用：容器给真实现，用例给替身也只按这几个方法写）。
import type { ApprovalDecision } from "@morlay/notifications/contract";
import type {
  ApprovalNotificationItem,
  NotificationAnswerBody,
  NotificationItem,
} from "@morlay/notifications/endpoint";
import type { NotificationPermissionState } from "./system-notifications.ts";

/**
 * 一题的答案（wire 形状）。
 *
 * 由已导出的作答请求体派生：契约面（`@morlay/notifications/endpoint`）导出了条目 / 请求体，
 * 单题与单条答案的类型就是它们的分量（再写一份手抄迟早漂）。
 */
export type NotificationAnswerItem = NotificationAnswerBody["answers"][number];

/** 一道问题（wire 形状，由提问条目派生）。 */
export type NotificationQuestion = Extract<
  NotificationItem,
  { readonly kind: "question" }
>["questions"][number];

/** 通知列表的一份快照：条目（已排序，两种 kind 同列）+ 是否读到过 + 上一次读的错误 + 系统通知失败原因。 */
export interface NotificationsSnapshot {
  readonly items: readonly NotificationItem[];
  /** 至少成功读到过一次（首帧的「读取中」判据）。 */
  readonly loaded: boolean;
  /** 上一次刷新失败的原因（成功刷新后清掉）；`undefined` = 没有错。 */
  readonly error?: string | undefined;
  /** 上一次系统通知没弹出来的原因（成功弹出后清掉）；`undefined` = 没有错。 */
  readonly systemError?: string | undefined;
}

/**
 * 视图要用到的 store 面：读快照 / 订阅变化 / 写口 / 系统通知权限。
 *
 * 声明成方法面而不是类本身：容器注入真实现（它满足这一面），用例给替身时只按这几个方法写。
 */
export interface NotificationsStoreFace {
  /** 当前快照（引用稳定：没变化时同一次渲染拿到同一个对象）。 */
  snapshot(): NotificationsSnapshot;
  /**
   * 订阅快照变化。
   * @param listener - 变化回调。
   * @returns 退订函数。
   */
  subscribe(listener: () => void): () => void;
  /** 重新拉列表。 */
  refresh(): Promise<void>;
  /**
   * 回答一条提问通知（整批提交）。
   * @param itemId - 条目 id。
   * @param answers - 每一题的答案。
   */
  answer(itemId: string, answers: readonly NotificationAnswerItem[]): Promise<void>;
  /**
   * 忽略一条提问通知。
   * @param itemId - 条目 id。
   */
  ignore(itemId: string): Promise<void>;
  /**
   * 标记一条通知已读。
   * @param itemId - 条目 id。
   */
  markRead(itemId: string): Promise<void>;
  /** 现在的系统通知权限态。 */
  permission(): NotificationPermissionState;
  /** 请求系统通知权限（要用户手势）。 */
  requestPermission(): Promise<void>;
  /** 上一次系统通知失败的原因（未授权 / 环境不支持不算失败，是 `undefined`）。 */
  lastSystemNotificationError(): string | undefined;
  /**
   * 就地决定一条挂起的审批（`allowed-once` / `rejected`）：成功后 store 自己刷新列表（条目变成结果态）。
   * @param item - 那条待批的审批条目。
   * @param decision - 决定。
   */
  decideApproval(item: ApprovalNotificationItem, decision: ApprovalDecision): Promise<void>;
}

/**
 * 失败原因：`Error` 取 message，其它（wire 上常是字符串）直接转。
 * @param cause - 抓到的错误。
 * @returns 一句可显示的原因。
 */
export function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** 面板里的一组：一个工作区（或在任何工作区之外的「其他」组）。 */
export interface NotificationGroup {
  /** 组的身份（React key）：工作区 id，或「其他」那一组的键。 */
  readonly key: string;
  /** 分组头的文案（工作区标题；「其他」组是本地化的那个词）。 */
  readonly title: string;
  /** 组里有几条。 */
  readonly count: number;
  /** 组内的条目（保持传进来的顺序）。 */
  readonly entries: readonly NotificationItem[];
}

// 「没归到任何工作区」那一组的键（条目上没有 `workspaceId`：宿主没解析到工作区）。
const UNGROUPED_KEY = "ungrouped";

/**
 * 把条目按宿主写进来的 `workspaceId` / `workspaceTitle` 分组。
 *
 * 组按第一次出现的顺序排；没有 `workspaceId` 的条目归最后一组「其他」（组名用传进来的本地化文案）。
 * @param items - 通知条目（已按未答 / 未读优先、时间倒序排好）。
 * @param otherTitle - 「其他」那一组的组名（本地化）。
 * @returns 分组（没有条目时是空数组）。
 */
export function notificationGroupsOf(
  items: readonly NotificationItem[],
  otherTitle: string,
): readonly NotificationGroup[] {
  if (items.length === 0) return [];
  const buckets = new Map<
    string,
    { readonly key: string; readonly title: string; readonly entries: NotificationItem[] }
  >();
  const order: string[] = [];
  let ungrouped: NotificationItem[] | undefined;
  for (const item of items) {
    const workspaceId = item.workspaceId;
    if (workspaceId === undefined) {
      ungrouped ??= [];
      ungrouped.push(item);
      continue;
    }
    const existing = buckets.get(workspaceId);
    if (existing !== undefined) {
      existing.entries.push(item);
      continue;
    }
    buckets.set(workspaceId, {
      key: workspaceId,
      title: item.workspaceTitle ?? workspaceId,
      entries: [item],
    });
    order.push(workspaceId);
  }
  const groups: NotificationGroup[] = order.map((key) => {
    const bucket = buckets.get(key);
    if (bucket === undefined) throw new Error(`notifications: 分组 ${key} 丢了`);
    return {
      key: bucket.key,
      title: bucket.title,
      count: bucket.entries.length,
      entries: bucket.entries,
    };
  });
  if (ungrouped !== undefined) {
    groups.push({
      key: UNGROUPED_KEY,
      title: otherTitle,
      count: ungrouped.length,
      entries: ungrouped,
    });
  }
  return groups;
}
