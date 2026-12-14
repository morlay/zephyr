// 公开面：**只有我们自己的语汇**（`Logger` / `LogSink` / `LogExporter` / `Tracer` / `Span`）。
//
// `@opentelemetry/*` 只出现在实现文件里，不从这里转出：换实现不动调用方。
export type {
  LogAttributeValue,
  LogAttributes,
  LogRecord,
  LogRecordAttributes,
  LogSeverity,
  LogValuer,
} from "./record.ts";
export type { LogBatch, LogExporter, LogResource } from "./exporter.ts";
export { LineLogExporter } from "./line-exporter.ts";
export {
  LOG_FORMAT_ENV,
  logFormatOf,
  severityNumberOf,
  severityTextOf,
  type LogFormat,
} from "./format.ts";
export { resourceOf, type ResourceConfig } from "./resource.ts";
export { isLogSink, LOG_SINK_SERVICE, type LogSink } from "./sink.ts";
export { LogSinkDefault, logLevelOf, type LogSinkConfig } from "./sink-default.service.ts";
export { isLogger, LOGGER_SERVICE, Logger, LoggerDefault } from "./logger.service.ts";
export {
  isTracer,
  TRACER_SERVICE,
  Tracer,
  TracerDefault,
  type Span,
  type TaskSpan,
} from "./tracer.service.ts";
