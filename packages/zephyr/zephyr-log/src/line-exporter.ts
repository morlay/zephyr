// 宿主侧的默认出口：一行一条，写 stdout。开发态人读（text）、生产态给收集端（json）。
//
// **环境差异都在出口这一层**：`LogSink` 是同一份实现，宿主用这个、生产换 collector 出口、
// 浏览器给 console 出口，换的都是 `LogExporter`。
//
// 为什么自己写而不是用 sdk 的 `ConsoleLogRecordExporter`：那个是诊断用途的彩色输出，形状不稳定；
// 我们要的是「一行一条、可 `JSON.parse`」这个**协议**。
import type { LogBatch, LogExporter } from "./exporter.ts";
import { jsonLineOf, logFormatOf, textLineOf } from "./format.ts";

/** 写 stdout 的出口（默认实现）。 */
export class LineLogExporter implements LogExporter {
  /**
   * 写出一批记录：每条一行，`text` / `json` 由 `logFormatOf` 决定。
   *
   * 每次导出读一次环境（判据与排查可以翻），写 stdout（不受日志级别过滤）。
   * @param batch - 记录与它们的 resource。
   */
  export(batch: LogBatch): void {
    const format = logFormatOf();
    const tty = format === "text" && process.stdout.isTTY;
    for (const record of batch.records) {
      const line =
        format === "text"
          ? textLineOf(record, tty)
          : JSON.stringify(jsonLineOf(record, batch.resource));
      process.stdout.write(`${line}\n`);
    }
  }

  /** 没有缓冲：无需冲刷。 */
  forceFlush(): void {}

  /** 没有资源要放：无需收尾。 */
  shutdown(): void {}
}
