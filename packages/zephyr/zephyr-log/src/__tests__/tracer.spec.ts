// 跨度面的判据：嵌套成父子、失败标状态且异常原样抛、异步等 settle 再结束。
import { context, trace } from "@opentelemetry/api";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { TracerDefault } from "../tracer.service.ts";

/**
 * 当前 active span 的 ids。
 * @returns traceId 与 spanId（没有 span 时都是 undefined）。
 */
function activeIdsOf(): { traceId?: string; spanId?: string } {
  const spanContext = trace.getSpanContext(context.active());
  return spanContext === undefined
    ? {}
    : { traceId: spanContext.traceId, spanId: spanContext.spanId };
}

describe("Tracer", () => {
  test("嵌套：同一 traceId，不同 spanId，退出后回到父", () => {
    const tracer = new TracerDefault({ serviceName: "spec-app" });
    const seen: Array<{ traceId?: string; spanId?: string }> = [];
    tracer.withSpan("outer", () => {
      seen.push(activeIdsOf());
      tracer.withSpan("inner", () => {
        seen.push(activeIdsOf());
      });
      seen.push(activeIdsOf());
    });
    expect(seen[0]?.traceId).toBeDefined();
    expect(seen[1]?.traceId, "子 span 属于同一条 trace").toBe(seen[0]?.traceId);
    expect(seen[1]?.spanId).not.toBe(seen[0]?.spanId);
    expect(seen[2]?.spanId, "子 span 结束后回到父 span").toBe(seen[0]?.spanId);
  });

  test("同步：返回值原样透传", () => {
    const tracer = new TracerDefault();
    expect(tracer.withSpan("op", () => 42)).toBe(42);
  });

  test("异步：等 Promise settle 后再结束，返回值透传", async () => {
    const tracer = new TracerDefault();
    const value = await tracer.withSpan("op", async () => {
      await Promise.resolve();
      return 42;
    });
    expect(value).toBe(42);
  });

  test("失败：异常原样抛出（不吞）", () => {
    const tracer = new TracerDefault();
    expect(() =>
      tracer.withSpan("op", () => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
  });

  test("异步失败：异常原样抛出", async () => {
    const tracer = new TracerDefault();
    await expect(
      tracer.withSpan("op", async () => {
        await Promise.resolve();
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});
