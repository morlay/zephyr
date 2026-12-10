// 格式判据：开发态人读、生产态 json；两种形态带同样的字段，作用域落成 semconv 的 `log.logger`。
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  jsonLineOf,
  logFormatOf,
  severityNumberOf,
  severityTextOf,
  textLineOf,
} from "../format.ts";

describe("日志格式", () => {
  test("开发态默认 text（NODE_ENV 不是 production）", () => {
    expect(logFormatOf({})).toBe("text");
    expect(logFormatOf({ NODE_ENV: "development" })).toBe("text");
  });

  test("生产态默认 json", () => {
    expect(logFormatOf({ NODE_ENV: "production" })).toBe("json");
  });

  test("ZEPHYR_LOG_FORMAT 显式覆盖两种形态", () => {
    expect(logFormatOf({ ZEPHYR_LOG_FORMAT: "json" })).toBe("json");
    expect(logFormatOf({ NODE_ENV: "production", ZEPHYR_LOG_FORMAT: "text" })).toBe("text");
  });

  test("认不出的取值回落到部署形态", () => {
    expect(logFormatOf({ NODE_ENV: "production", ZEPHYR_LOG_FORMAT: "yaml" })).toBe("json");
  });

  test("四个级别的数字档位与展示文本", () => {
    expect(severityNumberOf("error")).toBe(17);
    expect(severityNumberOf("warn")).toBe(13);
    expect(severityNumberOf("info")).toBe(9);
    expect(severityNumberOf("debug")).toBe(5);
    expect(severityTextOf("error")).toBe("ERROR");
  });

  test("json 行：OTLP 的协议字段，事件名与 trace 关联可选，作用域并进 attributes", () => {
    const line = jsonLineOf(
      {
        severity: "warn",
        body: "http request",
        eventName: "http request",
        attributes: { "url.path": "/api/session/list", duration_ms: 12 },
        scope: "spec",
        time: 1_700_000_000_000,
        traceId: "0af7651916cd43dd8448eb211c80319c",
        spanId: "b7ad6b7169203331",
      },
      { "service.name": "zephyr" },
    );
    expect(line["timeUnixNano"], "64 位整数在 JSON 里是字符串").toBe("1700000000000000000");
    expect(line["severityNumber"]).toBe(13);
    expect(line["severityText"]).toBe("WARN");
    expect(line["eventName"]).toBe("http request");
    expect(line["attributes"]).toEqual({
      "url.path": "/api/session/list",
      duration_ms: 12,
      "log.logger": "spec",
    });
    expect(line["traceId"]).toBe("0af7651916cd43dd8448eb211c80319c");
    expect(line["spanId"]).toBe("b7ad6b7169203331");
    expect(line["resource"]).toEqual({ "service.name": "zephyr" });
  });

  test("没有 span 就不写 traceId / spanId（不要空串）", () => {
    const line = jsonLineOf({ severity: "info", body: "x" }, {});
    expect(Object.hasOwn(line, "traceId")).toBe(false);
    expect(Object.hasOwn(line, "spanId")).toBe(false);
  });

  test("text 行：时间戳 + 级别 + 事件名 + 正文 + k=v + trace 前八位，非 TTY 不上色", () => {
    const line = textLineOf(
      {
        severity: "info",
        body: "http request",
        eventName: "http request",
        attributes: { "url.path": "/api/session/list" },
        scope: "spec",
        time: 1_700_000_000_000,
        traceId: "0af7651916cd43dd8448eb211c80319c",
      },
      false,
    );
    // 时间戳是**本地**时间（人读的先看本机这一刻），所以判「形状 + 就是这一刻」，不钉日期字面量：
    // `1700000000000` 在 UTC+8 是 11-15 08:53、在 UTC-5 是 11-14 19:53 —— 钉死某一天只在特定时区绿。
    const stamp = line.slice(0, 23);
    expect(stamp, "时间戳定长打头：YYYY-MM-DD HH:mm:ss.mmm").toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/,
    );
    // 按本地时区读回这一刻：形状对了但取的是 `Date.now()` 的实现会在这里红。
    expect(new Date(stamp).getTime(), "时间戳就是 record.time 那一刻").toBe(1_700_000_000_000);
    expect(line).toContain("INFO  http request");
    expect(line, "事件名与正文相同只显示一次").not.toContain("http request http request");
    expect(line).toContain("url.path=/api/session/list");
    expect(line).toContain("log.logger=spec");
    expect(line).toContain("trace=0af76519");
    expect(line).not.toContain("\u001b[");
  });
});
