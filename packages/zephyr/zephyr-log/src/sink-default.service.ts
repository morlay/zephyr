// 接收侧的默认实现：阈值 → sdk 的 LoggerProvider → 出口（`LogExporter`）。
//
// `@opentelemetry/sdk-logs` **只活在这个文件里**（provider / processor / resource / 时间戳 / trace 关联）。
// 公开面只有 `LogSink` 与构造参数里的 `LogExporter`。
//
// **不做任何全局声明**：provider 是这一行的私有字段，随 fiber 销毁（`onDispose` → `shutdown`）。
import { ExportResultCode } from "@opentelemetry/core";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  LoggerProvider,
  SimpleLogRecordProcessor,
  type LogRecordExporter as SdkLogRecordExporter,
  type ReadableLogRecord,
} from "@opentelemetry/sdk-logs";
import type { AnyValueMap, SeverityNumber } from "@opentelemetry/api-logs";
import { Injectable } from "@morlay/zephyr";
import type { LogBatch, LogExporter, LogResource } from "./exporter.ts";
import { envOf, severityNumberOf, severityTextOf } from "./format.ts";
import { LineLogExporter } from "./line-exporter.ts";
import type { LogRecord, LogRecordAttributes, LogSeverity } from "./record.ts";
import { resourceOf, type ResourceConfig } from "./resource.ts";
import { LogSink, LOG_SINK_SERVICE } from "./sink.ts";

/** 接收侧的配置（装配面可经 `configure(LogSinkDefault, …)` 覆盖）。 */
export interface LogSinkConfig extends ResourceConfig {
  /** 出口：**环境差异只落在这一格**（缺省写 stdout）。 */
  readonly exporter?: LogExporter;
  /** 级别门槛（缺省按 `ZEPHYR_LOG_LEVEL`）。 */
  readonly level?: LogSeverity;
}

/** 级别的大小序（数字越小越严重）。 */
const LEVEL_RANKS: Readonly<Record<LogSeverity, number>> = { error: 0, warn: 1, info: 2, debug: 3 };

/**
 * 门槛：`ZEPHYR_LOG_LEVEL=debug` 放开到 DEBUG，其余按 INFO（上游 `ctx.logger` 的默认级别）。
 * @param env - 读哪份环境（缺省 `envOf()`）。
 * @returns 门槛级别。
 */
export function logLevelOf(
  env: Readonly<Record<string, string | undefined>> = envOf(),
): LogSeverity {
  return env["ZEPHYR_LOG_LEVEL"] === "debug" ? "debug" : "info";
}

/**
 * 值能不能当 sdk 的 `SeverityNumber` 用（枚举是数字常量：`1..24`）。
 * @param value - 我们的映射表给出的值。
 * @returns 能不能当 sdk 的 severity number 用。
 */
function isSdkSeverityNumber(value: number): value is SeverityNumber {
  return Number.isInteger(value) && value >= 1 && value <= 24;
}

/**
 * 级别的 severity number（判过再交给 sdk）。
 * @param severity - 级别。
 * @returns sdk 认的数字档位。
 * @throws 映射表给出了越界的值（表写错了）。
 */
function sdkSeverityNumberOf(severity: LogSeverity): SeverityNumber {
  const value = severityNumberOf(severity);
  if (!isSdkSeverityNumber(value)) {
    throw new TypeError(`[zephyr-log] severityNumber 越界：${String(value)}`);
  }
  return value;
}

/**
 * 我们的属性表 → sdk 的属性表（记录里的值已是标量）。
 * @param attributes - 快照后的字段。
 * @returns sdk 认的属性表。
 */
function sdkAttributesOf(attributes: LogRecordAttributes | undefined): AnyValueMap {
  const map: AnyValueMap = {};
  for (const [key, value] of Object.entries(attributes ?? {})) map[key] = value;
  return map;
}

/**
 * sdk 的属性值 → 我们只认标量（数组 / 嵌套按 JSON 文本收一格）。
 * @param value - sdk 的属性值。
 * @returns 我们的属性值。
 */
function attributeValueOf(value: unknown): string | number | boolean {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    return value;
  return JSON.stringify(value);
}

/**
 * sdk 的属性表 → 我们的快照（`log.logger` 由 `scopeOfSdk` 单独取走）。
 * @param attributes - sdk 的属性表。
 * @returns 扁平表；没有可用字段时不给。
 */
function attributesOfSdk(
  attributes: Readonly<Record<string, unknown>>,
): LogRecordAttributes | undefined {
  const entries = Object.entries(attributes).filter(([key]) => key !== "log.logger");
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries.map(([key, value]) => [key, attributeValueOf(value)]));
}

/**
 * sdk 记录的级别 → 我们的级别（`severityText` 是我们写进去的，按它回落数字段）。
 * @param record - sdk 的记录。
 * @returns 级别。
 */
function severityOfSdk(record: ReadableLogRecord): LogSeverity {
  const text = (record.severityText ?? "").toLowerCase();
  if (text === "error" || text === "warn" || text === "info" || text === "debug") return text;
  // 枚举取成纯数字再比较：`SeverityNumber` 与字面量不属于同一枚举域。
  const number: number = record.severityNumber ?? 9;
  if (number >= 17) return "error";
  if (number >= 13) return "warn";
  if (number >= 9) return "info";
  return "debug";
}

/**
 * 记录的正文文本形（我们只写字符串，其余类型按 JSON 折一次）。
 * @param body - sdk 的 `body`。
 * @returns 文本。
 */
function bodyOfSdk(body: ReadableLogRecord["body"]): string {
  if (typeof body === "string") return body;
  if (body === undefined) return "";
  return JSON.stringify(body);
}

/**
 * 一条 sdk 记录 → 我们的记录（时间从 `hrTime` 换算成毫秒，span 关联可选）。
 * @param record - sdk 的记录。
 * @returns 记录。
 */
function recordOfSdk(record: ReadableLogRecord): LogRecord {
  const [seconds, nanos] = record.hrTime;
  const attributes = attributesOfSdk(record.attributes);
  const scope = Reflect.get(record.attributes, "log.logger");
  const span = record.spanContext;
  return {
    severity: severityOfSdk(record),
    body: bodyOfSdk(record.body),
    ...(record.eventName === undefined ? {} : { eventName: record.eventName }),
    time: seconds * 1000 + Math.floor(nanos / 1_000_000),
    ...(attributes === undefined ? {} : { attributes }),
    ...(typeof scope === "string" ? { scope } : {}),
    ...(span === undefined ? {} : { traceId: span.traceId, spanId: span.spanId }),
  };
}

/** sdk 的 exporter 面 → 我们的 `LogExporter`：只做形状转换（我们的模型进、我们的模型出）。 */
class SdkBridge implements SdkLogRecordExporter {
  /**
   * @param exporter - 真正写出去的那一层。
   * @param resource - 这一批共同的 resource。
   */
  constructor(
    private readonly exporter: LogExporter,
    private readonly resource: LogResource,
  ) {}

  /**
   * 导出一批记录（`SimpleLogRecordProcessor` 同步调用）。
   * @param logs - 这一批记录。
   * @param resultCallback - 导出结果回执。
   */
  export(
    logs: ReadableLogRecord[],
    resultCallback: (result: { code: ExportResultCode }) => void,
  ): void {
    const batch: LogBatch = { resource: this.resource, records: logs.map(recordOfSdk) };
    this.exporter.export(batch);
    resultCallback({ code: ExportResultCode.SUCCESS });
  }

  /** 没有缓冲：无需冲刷。 */
  forceFlush(): Promise<void> {
    return Promise.resolve();
  }

  /** 没有资源要放：无需收尾。 */
  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}

/** 接收侧的默认实现：`enabled` 是阈值，`log` 走 sdk 的 provider。 */
@Injectable({ name: LOG_SINK_SERVICE })
export class LogSinkDefault extends LogSink {
  private readonly provider: LoggerProvider;

  /** sdk 的记录面（只在本文件用）。 */
  private readonly records: ReturnType<LoggerProvider["getLogger"]>;

  /** 这一批共同的 resource（导出时交给出口）。 */
  readonly resource: LogResource;

  /** 门槛的大小序（`enabled(level)` 用它比较）。 */
  private readonly threshold: number;

  /**
   * @param config - 装配面的覆盖（出口 / 宿主事实 / 服务名 / 门槛）。
   */
  constructor(config: LogSinkConfig = {}) {
    super();
    this.resource = resourceOf(config);
    this.threshold = LEVEL_RANKS[config.level ?? logLevelOf()];
    const exporter = config.exporter ?? new LineLogExporter();
    this.provider = new LoggerProvider({
      resource: resourceFromAttributes(this.resource),
      processors: [
        new SimpleLogRecordProcessor({ exporter: new SdkBridge(exporter, this.resource) }),
      ],
    });
    this.records = this.provider.getLogger("zephyr");
  }

  /**
   * 这一级要不要收。
   * @param level - 级别。
   * @returns 收不收。
   */
  enabled(level: LogSeverity): boolean {
    return LEVEL_RANKS[level] <= this.threshold;
  }

  /**
   * 写一条记录（时间没给就取此刻；trace 关联由 sdk 从 active context 取）。
   * @param record - 记录。
   */
  log(record: LogRecord): void {
    this.records.emit({
      severityNumber: sdkSeverityNumberOf(record.severity),
      severityText: severityTextOf(record.severity),
      body: record.body,
      ...(record.eventName === undefined ? {} : { eventName: record.eventName }),
      // 作用域落成 semconv 的 `log.logger`，与显式字段并在一张表里（回读时再拆回 `scope`）。
      attributes: sdkAttributesOf(
        record.scope === undefined
          ? record.attributes
          : { ...record.attributes, "log.logger": record.scope },
      ),
      ...(record.time === undefined ? {} : { timestamp: record.time }),
    });
  }

  /** 随 fiber 销毁：把 provider 关掉（之后的 `log` 是空操作）。 */
  protected onDispose(): void {
    void this.provider.shutdown();
  }
}
