// 事件 `type`/`data` 的**成对改写**（读路径与编辑编排共用）：上游没有这个函数，是我们自己的工具。
//
// 上游用字符串事件名派发；这里只处理「一条事件的 type 与 data 相配」这件事，与 `SessionEventMap` 同一个 home。
import type { SessionEvent, SessionEventMap, SessionEventType } from "@deepseek-ai/dsh-session";

/**
 * 判据：这是一条 `type` 与 `data` 成对的事件（且就是传进来的那两格）。
 * @param value - 候选事件。
 * @param type - 期望的类型。
 * @param data - 期望的数据。
 * @returns 能不能当 `SessionEvent<T>` 用。
 */
function isEventOf<T extends SessionEventType>(
  value: unknown,
  type: T,
  data: SessionEventMap[T],
): value is SessionEvent<T> {
  if (typeof value !== "object" || value === null) return false;
  return Reflect.get(value, "type") === type && Reflect.get(value, "data") === data;
}

/**
 * 把一条事件的 `type` 与 `data` **成对**换掉。
 *
 * 「`event.type` 与 `event.data` 相配」这件事在联合类型上表达不出来（展开一条联合事件时 `type` 各支冲突，
 * TS 连可比性都不给），所以配对由**调用方**在签名里给出：`T` 与 `SessionEventMap[T]` 一起传。断言只在本
 * 函数内发生一次，比在每个改写点各写一条 `as unknown as` 收口；读路径与编辑编排共用这一处。
 * @param event - 原事件（`seq` / `time` / 信封字段都保留）。
 * @param type - 新类型。
 * @param data - 新类型对应的数据。
 * @returns 换过 type/data 的事件。
 */
export function withEventType<T extends SessionEventType>(
  event: SessionEvent,
  type: T,
  data: SessionEventMap[T],
): SessionEvent<T> {
  const next = { ...event, type, data };
  // 配对由签名保证（`T` 与 `SessionEventMap[T]` 一起传）；这里判的是「产物的 type/data 就是给的那两格」，
  // 失败说明有人在中途改写了事件 —— 不是类型问题，是数据问题，所以当场抛。
  if (!isEventOf(next, type, data)) {
    throw new TypeError(`[session] 换事件 type/data 之后不配对：${type}`);
  }
  return next;
}
