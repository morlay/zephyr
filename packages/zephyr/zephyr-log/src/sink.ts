// 接收侧的接缝：记录进来之后的所有事（阈值、sdk、出口）都在实现里，业务只写消息。
//
// 这里刻意不出现任何 sdk 类型：`LogSinkDefault` 才是实现，业务与判据只认这个接口。
import { Injectable } from "@morlay/zephyr";
import type { LogRecord, LogSeverity } from "./record.ts";

/** 服务名（inject 用它取实例；不与上游的 `logger` 争这个名字）。 */
export const LOG_SINK_SERVICE = "logSink";

/** 接收侧：一条记录的去处（契约是抽象类：`inject` 需要一个运行期令牌）。 */
@Injectable({ name: LOG_SINK_SERVICE })
export abstract class LogSink {
  /**
   * 这一级要不要收（false 时调用方不该构造记录、不该求值惰性属性）。
   * @param level - 级别。
   * @returns 收不收。
   */
  abstract enabled(level: LogSeverity): boolean;

  /**
   * 写一条**已求值、已快照**的记录。
   * @param record - 记录。
   */
  abstract log(record: LogRecord): void;
}

/**
 * 值的形状判据：一个真的接收侧。
 *
 * 为什么要判：`inject.optional(LogSink)` 在**构造期**给的是占位符（有对象、没有成员），真实例
 * （或没有提供者的 `undefined`）要等装配阶段才换上。所以「有没有装这一行」只能在使用时按形状看。
 * @param value - `inject.optional(LogSink)` 拿到的值。
 * @returns 是不是可用的接收侧。
 */
export function isLogSink(value: unknown): value is LogSink {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "enabled") === "function" &&
    typeof Reflect.get(value, "log") === "function"
  );
}
