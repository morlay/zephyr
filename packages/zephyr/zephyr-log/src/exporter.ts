// 出口契约：**我们自己维护**的那一层（环境差异都在这里）。
//
// 判据只有一条：换一个出口（stdout / collector / console / 测试替身）不改调用方一行——
// `LogSink` 收 `LogExporter`，默认实现写 stdout。
import type { LogRecord, LogRecordAttributes } from "./record.ts";

/** resource：进程级事实（服务名、部署形态、pid）。 */
export type LogResource = LogRecordAttributes;

/** 一次导出的一批记录（同步调用）。 */
export interface LogBatch {
  /** 这一批共同的 resource。 */
  readonly resource: LogResource;
  /** 记录（每条已带 `time` 与 trace 关联）。 */
  readonly records: readonly LogRecord[];
}

/** 出口：写出记录的地方。 */
export interface LogExporter {
  /**
   * 写出一批记录。
   * @param batch - 记录与它们的 resource。
   */
  export(batch: LogBatch): void;

  /** 冲刷缓冲（没有缓冲的实现可以不提供）。 */
  forceFlush?(): void;

  /** 收尾（释放文件 / 连接；没有资源要放的实现可以不提供）。 */
  shutdown?(): void;
}
