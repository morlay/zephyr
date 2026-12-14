// 业务面：只有「写一条消息」与「派生」。没有 `write(record)`，也没有 `act`。
//
// 写一条记录分四步，且 `enabled(level)` 为 false 时一步都不做：
//   ① 合并 `with()` 派生的字段与本次字段；
//   ② 惰性值（`LogValuer`）求值——大对象自己压成摘要；
//   ③ `structuredClone` 整张表，得到不可变快照；
//   ④ 交给 `LogSink.log`。
//
// 快照是硬要求：导出可能不是即时的，延迟求值会记成「最后的值」。
import { inject, Injectable } from "@morlay/zephyr";
import type {
  LogAttributes,
  LogAttributeValue,
  LogRecordAttributes,
  LogSeverity,
  LogValuer,
} from "./record.ts";
import { isLogSink, LogSink } from "./sink.ts";

/** 服务名（`ctx.log` 与 `inject(Logger)` 是同一个实例）。 */
export const LOGGER_SERVICE = "log";

/** 派生出来的作用域（不可变）。 */
interface LogChannel {
  /** `withName` 拼接出来的名字（落 `log.logger`）。 */
  readonly name: string;
  /** `with()` 累积的字段。 */
  readonly attributes: LogAttributes;
}

/** 根作用域（没有名字、没有字段）。 */
const ROOT_CHANNEL: LogChannel = { name: "", attributes: {} };

/**
 * 值的形状判据：一个真的日志面。
 *
 * 为什么要判：`inject.optional(Logger)` 在构造期给的是占位符（有对象、没有成员），真实例（或没有
 * 提供者的 `undefined`）要等装配阶段才换上。
 * @param value - `inject.optional(Logger)` 拿到的值。
 * @returns 是不是可用的日志面。
 */
export function isLogger(value: unknown): value is Logger {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "info") === "function" &&
    typeof Reflect.get(value, "withName") === "function"
  );
}

/** 业务面：级别方法 + 派生 + 门槛判据。 */
@Injectable({ name: LOGGER_SERVICE })
export abstract class Logger {
  /**
   * 调试细节。
   * @param body - 一句人读的正文。
   * @param attributes - 结构化字段。
   */
  abstract debug(body: string, attributes?: LogAttributes): void;

  /**
   * 常规信息。
   * @param body - 一句人读的正文。
   * @param attributes - 结构化字段。
   */
  abstract info(body: string, attributes?: LogAttributes): void;

  /**
   * 可恢复的异常情况。
   * @param body - 一句人读的正文。
   * @param attributes - 结构化字段。
   */
  abstract warn(body: string, attributes?: LogAttributes): void;

  /**
   * 失败：`Error` 会展开成 `exception.*` 与 `error.type`，字符串就是正文。
   *
   * 不接受 `unknown`：捕获到什么都可能，猜类型会把真正的失败埋进 `[object Object]`。
   * @param err - 失败对象或一句话。
   * @param attributes - 结构化字段。
   */
  abstract error(err: Error | string, attributes?: LogAttributes): void;

  /**
   * 一个带事件名的记录（事件名落 OTLP 的 `eventName`，比塞进 body 更适合查询）。
   * @param name - 事件名（如 `http request`）。
   * @param attributes - 结构化字段。
   */
  abstract event(name: string, attributes?: LogAttributes): void;

  /**
   * 这一级会不会被收（false 时调用方不要构造字段）。
   * @param level - 级别。
   * @returns 收不收。
   */
  abstract enabled(level: LogSeverity): boolean;

  /**
   * 派生一个带固定字段的 logger。
   * @param attributes - 追加的字段（同键覆盖）。
   * @returns 新的 logger（不可变）。
   */
  abstract with(attributes: LogAttributes): Logger;

  /**
   * 派生一个带名字的 logger（`a` → `a/b`，落 semconv 的 `log.logger`）。
   * @param name - 名字段。
   * @returns 新的 logger（不可变）。
   */
  abstract withName(name: string): Logger;
}

/**
 * 值是不是惰性的（标量都是原始值，`object` 就只剩 `LogValuer`）。
 * @param value - 业务给的字段值。
 * @returns 是不是惰性值。
 */
function isLogValuer(value: LogAttributeValue | LogValuer): value is LogValuer {
  return typeof value === "object" && value !== null;
}

/**
 * 惰性值求值（只有 `toJSON` 的实现才算惰性；标量原样返回）。
 * @param value - 业务给的字段值。
 * @returns 标量。
 */
function valueOf(value: LogAttributeValue | LogValuer): LogAttributeValue {
  return isLogValuer(value) ? value.toJSON() : value;
}

/**
 * 求值 + 快照：得到一张只有标量、与业务对象脱钩的表。
 * @param attributes - 合并后的字段。
 * @returns 快照（没有字段时是空表）。
 */
function snapshotOf(attributes: LogAttributes): LogRecordAttributes {
  const flat: Record<string, LogAttributeValue> = {};
  for (const [key, value] of Object.entries(attributes)) flat[key] = valueOf(value);
  // 必须 clone：业务之后改原对象不能影响已经记录的日志（导出可能不是即时的）。
  return structuredClone(flat);
}

/** 业务面的实现：`LogSink` 可选（没装日志行时全部空转，业务照跑）。 */
export class LoggerDefault extends Logger {
  /** 装配给的那份接收侧（构造期是占位符，见 `isLogSink`）。 */
  private readonly provided = inject.optional(LogSink);

  /** 派生实例显式带过来的接收侧（构造期注入不参与派生）。 */
  private readonly given: LogSink | undefined;

  /** 这个实例的作用域。 */
  private readonly channel: LogChannel;

  /**
   * @param init - 派生用（装配期不传；传了就是派生实例）。
   */
  constructor(init?: { readonly channel?: LogChannel; readonly sink?: LogSink }) {
    super();
    this.channel = init?.channel ?? ROOT_CHANNEL;
    this.given = init?.sink;
  }

  /** @param body - 一句人读的正文。 @param attributes - 结构化字段。 */
  debug(body: string, attributes?: LogAttributes): void {
    this.write("debug", body, attributes);
  }

  /** @param body - 一句人读的正文。 @param attributes - 结构化字段。 */
  info(body: string, attributes?: LogAttributes): void {
    this.write("info", body, attributes);
  }

  /** @param body - 一句人读的正文。 @param attributes - 结构化字段。 */
  warn(body: string, attributes?: LogAttributes): void {
    this.write("warn", body, attributes);
  }

  /** @param err - 失败对象或一句话。 @param attributes - 结构化字段。 */
  error(err: Error | string, attributes?: LogAttributes): void {
    const extra: LogAttributes =
      err instanceof Error
        ? {
            "error.type": err.name,
            "exception.message": err.message,
            ...(err.stack === undefined ? {} : { "exception.stacktrace": err.stack }),
          }
        : {};
    this.write("error", err instanceof Error ? err.message : err, { ...attributes, ...extra });
  }

  /** @param name - 事件名。 @param attributes - 结构化字段。 */
  event(name: string, attributes?: LogAttributes): void {
    this.write("info", name, attributes, name);
  }

  /** @param level - 级别。 @returns 收不收。 */
  enabled(level: LogSeverity): boolean {
    return this.sink()?.enabled(level) ?? false;
  }

  /** @param attributes - 追加的字段。 @returns 新的 logger。 */
  with(attributes: LogAttributes): Logger {
    return this.derive({
      name: this.channel.name,
      attributes: { ...this.channel.attributes, ...attributes },
    });
  }

  /** @param name - 名字段。 @returns 新的 logger。 */
  withName(name: string): Logger {
    const joined = this.channel.name === "" ? name : `${this.channel.name}/${name}`;
    return this.derive({ name: joined, attributes: this.channel.attributes });
  }

  /**
   * 派生一个同源的 logger（接收侧一起带过去）。
   * @param channel - 新的作用域。
   * @returns 新的 logger。
   */
  private derive(channel: LogChannel): Logger {
    const sink = this.sink();
    return new LoggerDefault({ channel, ...(sink === undefined ? {} : { sink }) });
  }

  /**
   * 这条记录该交给谁（没装日志行时 `undefined`：全部空转）。
   * @returns 接收侧，或 `undefined`。
   */
  private sink(): LogSink | undefined {
    const value: unknown = this.given ?? this.provided;
    return isLogSink(value) ? value : undefined;
  }

  /**
   * 写一条记录：门槛 → 合并 → 求值 → 快照 → 交出去。
   * @param severity - 级别。
   * @param body - 正文。
   * @param attributes - 本次字段。
   * @param eventName - 事件名（给了就落 `eventName`）。
   */
  private write(
    severity: LogSeverity,
    body: string,
    attributes?: LogAttributes,
    eventName?: string,
  ): void {
    const sink = this.sink();
    if (sink === undefined || !sink.enabled(severity)) return;
    const snapshot = snapshotOf({ ...this.channel.attributes, ...attributes });
    sink.log({
      severity,
      body,
      ...(eventName === undefined ? {} : { eventName }),
      ...(Object.keys(snapshot).length === 0 ? {} : { attributes: snapshot }),
      ...(this.channel.name === "" ? {} : { scope: this.channel.name }),
    });
  }
}
