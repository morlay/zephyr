// 两种输出形态（开发态人读 / 生产态给收集端）与级别的两套名字（severity 的数字与展示文本）。
//
// JSON 的字段名是 **OTLP Logs 的协议**（`timeUnixNano` / `severityNumber` / `body` / `attributes` / `resource`），
// 不是某个库的类型：收集端的 filelog receiver 认的就是这套键。
import type { LogRecord, LogRecordAttributes, LogSeverity } from "./record.ts";
import type { LogResource } from "./exporter.ts";

/** 一行记录的形状：开发态人读（text），生产态给收集端（json）。 */
export type LogFormat = "json" | "text";

/** 显式指定格式的环境变量（`ZEPHYR_` 前缀：框架自己的诊断开关）。 */
export const LOG_FORMAT_ENV = "ZEPHYR_LOG_FORMAT";

/**
 * 运行期的环境表：浏览器里 `process` 可能不存在（读不到就当空表，格式回落到 text）。
 * @returns 环境表。
 */
export function envOf(): Readonly<Record<string, string | undefined>> {
  return typeof process === "undefined" ? {} : process.env;
}

/**
 * 这个进程该用哪种格式：`ZEPHYR_LOG_FORMAT` 优先，否则按部署形态——生产 json（给收集端），
 * 其余（dev 运行时、测试）text（给人读）。
 * @param env - 读哪份环境（缺省 `envOf()`；判据给假表）。
 * @returns 选出的格式。
 */
export function logFormatOf(
  env: Readonly<Record<string, string | undefined>> = envOf(),
): LogFormat {
  const explicit = env[LOG_FORMAT_ENV];
  if (explicit === "json" || explicit === "text") return explicit;
  return env["NODE_ENV"] === "production" ? "json" : "text";
}

/** 级别 → OTel 的 severity number（ERROR 17 / WARN 13 / INFO 9 / DEBUG 5）。 */
const SEVERITY_NUMBERS: Readonly<Record<LogSeverity, number>> = {
  error: 17,
  warn: 13,
  info: 9,
  debug: 5,
};

/** 级别 → 展示文本（大写：终端里扫一眼就够）。 */
const SEVERITY_TEXTS: Readonly<Record<LogSeverity, string>> = {
  error: "ERROR",
  warn: "WARN",
  info: "INFO",
  debug: "DEBUG",
};

/**
 * 级别的 severity number。
 * @param severity - 级别。
 * @returns OTel 的数字档位。
 */
export function severityNumberOf(severity: LogSeverity): number {
  return SEVERITY_NUMBERS[severity];
}

/**
 * 级别的展示文本。
 * @param severity - 级别。
 * @returns 大写级别名。
 */
export function severityTextOf(severity: LogSeverity): string {
  return SEVERITY_TEXTS[severity];
}

/**
 * 记录的结构化字段：作用域落成 semconv 的 `log.logger`，与显式属性并在一张表里。
 * @param record - 记录。
 * @returns 扁平表（没有字段时是空表）。
 */
function attributesOf(record: LogRecord): LogRecordAttributes {
  const attributes = record.attributes ?? {};
  return record.scope === undefined ? attributes : { ...attributes, "log.logger": record.scope };
}

/**
 * 记录的时间（epoch ms）：没给就是此刻。
 * @param record - 记录。
 * @returns 毫秒。
 */
function timeOf(record: LogRecord): number {
  return record.time ?? Date.now();
}

/**
 * 一条记录 → 一行 OTLP Logs JSON 的对象形。
 *
 * 没有 span 时不写 `traceId` / `spanId`：空串会被收集端当成「有 trace」去 join 一个不存在的 span。
 * @param record - 记录。
 * @param resource - 这一批共同的 resource。
 * @returns 可 `JSON.stringify` 的对象。
 */
export function jsonLineOf(record: LogRecord, resource: LogResource): Record<string, unknown> {
  return {
    // 64 位整数在 JSON 里只能是字符串（OTLP 的约定）。
    timeUnixNano: (BigInt(timeOf(record)) * 1_000_000n).toString(),
    severityNumber: severityNumberOf(record.severity),
    severityText: severityTextOf(record.severity),
    ...(record.eventName === undefined ? {} : { eventName: record.eventName }),
    body: record.body,
    attributes: attributesOf(record),
    ...(record.traceId === undefined ? {} : { traceId: record.traceId }),
    ...(record.spanId === undefined ? {} : { spanId: record.spanId }),
    resource,
  };
}

/**
 * 两位补零（时间戳用）。
 * @param value - 数字。
 * @returns 至少两位。
 */
function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * 本地时间戳（`YYYY-MM-DD HH:MM:SS.mmm`）：人读时先看这一刻。
 * @param time - epoch ms。
 * @returns 定长的一段时间戳。
 */
function stampOf(time: number): string {
  const at = new Date(time);
  const millis = String(at.getMilliseconds()).padStart(3, "0");
  return (
    `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ` +
    `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}.${millis}`
  );
}

/** 级别 → ANSI 颜色（只在 TTY 里用：重定向到文件时上色只会变成乱码）。 */
const LEVEL_COLORS: Readonly<Record<LogSeverity, string>> = {
  error: "31",
  warn: "33",
  info: "32",
  debug: "90",
};

/**
 * 属性值的人读形（字符串不带引号；带空白的加引号，免得一行歧义）。
 * @param value - 属性值。
 * @returns 文本。
 */
function textValueOf(value: string | number | boolean): string {
  if (typeof value === "string") return /\s/.test(value) ? JSON.stringify(value) : value;
  return JSON.stringify(value);
}

/**
 * 一条记录 → 一行人读文本：时间戳、级别、事件名与正文、`k=v` 属性、trace 前八位。
 * @param record - 记录。
 * @param tty - 是否给终端上色。
 * @returns 一行文本（不含换行）。
 */
export function textLineOf(record: LogRecord, tty: boolean): string {
  const text = severityTextOf(record.severity);
  const label = text.padEnd(5);
  const head = tty ? `\u001b[${LEVEL_COLORS[record.severity]}m${label}\u001b[0m` : label;
  // 事件名与正文相同（`event()` 就是这么写的）时只显示一次，免得一行里出现两遍。
  const event =
    record.eventName === undefined || record.eventName === record.body
      ? ""
      : `${record.eventName} `;
  const attributes = Object.entries(attributesOf(record))
    .map(([key, value]) => `${key}=${textValueOf(value)}`)
    .join(" ");
  const trace = record.traceId === undefined ? "" : ` trace=${record.traceId.slice(0, 8)}`;
  return `${stampOf(timeOf(record))} ${head} ${event}${record.body}${attributes === "" ? "" : ` ${attributes}`}${trace}`;
}
