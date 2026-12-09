import { provide } from "@morlay/zephyr";
import { LoggerDefault, LogSinkDefault, TracerDefault } from "@morlay/zephyr-log";
import { LoggerExporterDefault } from "./logger-exporter.service.ts";

/**
 * 日志与跨度的装配行：接收侧（`LogSinkDefault`）、业务面（`LoggerDefault`）、跨度面（`TracerDefault`），
 * 外加把 `ctx.logger` 接进来的适配行。
 *
 * 三层跟着这份清单走：只装「日志」不装 web 面的装配也能有出口。服务名是 `logSink` / `log` / `trace`——
 * 不占用上游的 `logger`（那个名字归 cordis 的 `ctx.logger`）。
 */
export const provideLoggerExporter = provide([
  LoggerExporterDefault,
  LogSinkDefault,
  LoggerDefault,
  TracerDefault,
]);
