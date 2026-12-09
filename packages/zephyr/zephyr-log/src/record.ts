// 日志的语汇（**我们自己的**）：severity / body / eventName / attributes / scope / time / trace 关联。
//
// 这里刻意不出现任何 OTel 类型：`@opentelemetry/*` 只在实现文件里，换实现不动调用方。

/** 日志属性的值：只放标量（嵌套请展开成扁平键，与 OTel 的 AttributeValue 同口径）。 */
export type LogAttributeValue = string | number | boolean;

/**
 * 惰性求值的属性：`Logger` 在**记录那一刻**调 `toJSON()` 取值，然后快照。
 *
 * 用它把「大对象压成摘要」的成本放在值对象自己手里，而不是让日志库做深拷贝；
 * 求值只发生在 `enabled(level)` 为 true 时。
 */
export interface LogValuer {
  /**
   * 求值。
   * @returns 标量（嵌套请自行展开成扁平键）。
   */
  toJSON(): LogAttributeValue;
}

/** 业务传给日志的字段表（值可以是惰性的）。 */
export type LogAttributes = Readonly<Record<string, LogAttributeValue | LogValuer>>;

/** 记录里的字段表（已求值、已快照，只有标量）。 */
export type LogRecordAttributes = Readonly<Record<string, LogAttributeValue>>;

/** 四个级别（与上游 `ctx.logger` 的方法名同域）。 */
export type LogSeverity = "error" | "warn" | "info" | "debug";

/**
 * 一条记录：调用方只管「什么级别、说了什么、带哪些字段」。
 *
 * `attributes` 是**快照**：`Logger` 记录时求值并 clone 过，之后业务改原对象不影响它。
 * 时间、resource 与 trace 关联由实现补（`traceId`/`spanId` 只在有 active span 时出现）。
 */
export interface LogRecord {
  /** 级别（决定 severity number / text）。 */
  readonly severity: LogSeverity;
  /** 给人读的一句话（`error` 时是异常的 message）。 */
  readonly body: string;
  /** 事件名（OTLP 的 `eventName`）：结构化的事件标识，比 body 更适合查询。 */
  readonly eventName?: string;
  /** 结构化字段（快照）。 */
  readonly attributes?: LogRecordAttributes;
  /** 谁在说话（落成 semconv 的 `log.logger`）。 */
  readonly scope?: string;
  /** 产生时刻（epoch ms）；不给就取 emit 那一刻。 */
  readonly time?: number;
  /** 当前 span 的 trace id（没有 span 就不写）。 */
  readonly traceId?: string;
  /** 当前 span 的 span id（没有 span 就不写）。 */
  readonly spanId?: string;
}
