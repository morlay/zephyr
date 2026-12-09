// 接收侧与出口的判据：换一个 `LogExporter` 就能把记录接走（resource / 字段 / trace 关联都在），
// 阈值按 `levels` 语义挡住低级别。
import { describe, expect, test } from "@morlay/zephyr/testing";
import type { LogBatch, LogExporter } from "../exporter.ts";
import { LogSinkDefault } from "../sink-default.service.ts";
import { TracerDefault } from "../tracer.service.ts";

/** 收批次的假出口。 */
class FakeExporter implements LogExporter {
  readonly batches: LogBatch[] = [];

  /**
   * 收下这一批。
   * @param batch - 记录与 resource。
   */
  export(batch: LogBatch): void {
    this.batches.push(batch);
  }
}

describe("LogSink", () => {
  test("阈值：低于门槛的级别不收", () => {
    const sink = new LogSinkDefault({ exporter: new FakeExporter(), level: "warn" });
    expect(sink.enabled("debug")).toBe(false);
    expect(sink.enabled("info")).toBe(false);
    expect(sink.enabled("warn")).toBe(true);
    expect(sink.enabled("error")).toBe(true);
  });

  test("记录与 resource 原样交给出口（时间不丢）", () => {
    const exporter = new FakeExporter();
    const sink = new LogSinkDefault({ exporter, serviceName: "spec-app", serviceVersion: "1.2.3" });
    sink.log({
      severity: "warn",
      body: "http request",
      eventName: "http request",
      attributes: { "url.path": "/api/session/list" },
      scope: "spec",
      time: 1_700_000_000_000,
    });
    expect(exporter.batches).toHaveLength(1);
    const batch = exporter.batches[0];
    expect(batch?.resource["service.name"]).toBe("spec-app");
    expect(batch?.resource["service.version"]).toBe("1.2.3");
    expect(batch?.records[0]).toMatchObject({
      severity: "warn",
      body: "http request",
      eventName: "http request",
      attributes: { "url.path": "/api/session/list" },
      scope: "spec",
      time: 1_700_000_000_000,
    });
  });

  test("有 active span 时记录带 traceId / spanId", () => {
    const exporter = new FakeExporter();
    const sink = new LogSinkDefault({ exporter });
    const tracer = new TracerDefault({ serviceName: "spec-app" });
    tracer.withSpan("op", () => {
      sink.log({ severity: "info", body: "inside" });
    });
    const record = exporter.batches[0]?.records[0];
    expect(record?.traceId, "trace id 是 16 字节的十六进制串").toMatch(/^[0-9a-f]{32}$/);
    expect(record?.spanId).toMatch(/^[0-9a-f]{16}$/);
  });
});
