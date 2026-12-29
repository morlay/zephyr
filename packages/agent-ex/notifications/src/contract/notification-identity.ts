// 通知条目身份的品牌词汇：类型、判据与铸造函数（契约面两端共用）。
//
// 本包自有词汇（上游没有出处），形态照 `dsh-session` 的会话品牌词汇与 `dsh-agent` 的 `tool-call-id`：
// 谓词只返回 boolean（不带任何断言），铸造函数判过之后 TS 已经收窄，`return id` 不需要 `as`。
// 品牌只活在类型层，运行期就是字符串（存储键、wire 路径段、上游 `callId` 都是同一个字符串）。

declare const notificationIdBrand: unique symbol;

/** 通知条目的身份：品牌字符串（`NotificationId("...")` 铸造）。 */
export type NotificationId = string & { readonly [notificationIdBrand]: "NotificationId" };

/**
 * 判据：值是不是一个通知条目身份（品牌只活在类型层，可判的只有载体类型）。
 * @param value - 任意值。
 * @returns 是不是字符串。
 */
export function isNotificationId(value: unknown): value is NotificationId {
  return typeof value === "string";
}

/**
 * 铸造一个通知条目身份（恒等 + 一次载体判据，不改值）。
 * @param id - wire 路径段 / 存储键上的裸字符串。
 * @returns 同一个字符串，带上品牌。
 * @throws 它不是字符串。
 */
export function NotificationId(id: string): NotificationId {
  if (!isNotificationId(id)) throw new TypeError("[notifications] NotificationId 要一个字符串");
  return id;
}
