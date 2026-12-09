// 业务面的判据：派生的不可变性、**记录即快照**、惰性值只在 `enabled` 为 true 时求值、错误展开。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { LoggerDefault } from "../logger.service.ts";
import type { LogRecord, LogSeverity } from "../record.ts";
import { LogSink } from "../sink.ts";

/**
 * 收记录的假接收侧。
 * @param enabled - 门槛判据（缺省全收）。
 * @returns 接收侧与它收到的记录。
 */
/** 假接收侧：门槛固定、记录进数组。 */
class FakeSink extends LogSink {
  /**
   * @param enabledValue - 门槛判据。
   * @param records - 收到的记录。
   */
  constructor(
    private readonly enabledValue: boolean,
    private readonly records: LogRecord[],
  ) {
    super();
  }

  /** @param _level - 级别（判据忽略）。 @returns 收不收。 */
  enabled(_level: LogSeverity): boolean {
    return this.enabledValue;
  }

  /** @param record - 记录。 */
  log(record: LogRecord): void {
    this.records.push(record);
  }
}

function sinkOf(enabled = true): { sink: LogSink; records: LogRecord[] } {
  const records: LogRecord[] = [];
  return { records, sink: new FakeSink(enabled, records) };
}

describe("Logger", () => {
  test("记录即快照：之后改原对象不影响已记录的值", () => {
    const { sink, records } = sinkOf();
    const logger = new LoggerDefault({ sink });
    const attributes = { "url.path": "/before" };
    logger.info("x", attributes);
    attributes["url.path"] = "/after";
    expect(records[0]?.attributes).toEqual({ "url.path": "/before" });
  });

  test("惰性值在记录那一刻求值一次", () => {
    const { sink, records } = sinkOf();
    const logger = new LoggerDefault({ sink });
    let evaluated = 0;
    const value = {
      toJSON: (): string => {
        evaluated += 1;
        return "summary";
      },
    };
    logger.info("x", { big: value });
    expect(evaluated).toBe(1);
    expect(records[0]?.attributes).toEqual({ big: "summary" });
  });

  test("enabled 为 false 时不求值、不写记录", () => {
    const { sink, records } = sinkOf(false);
    const logger = new LoggerDefault({ sink });
    let evaluated = 0;
    logger.debug("x", {
      big: {
        toJSON: (): string => {
          evaluated += 1;
          return "v";
        },
      },
    });
    expect(evaluated).toBe(0);
    expect(records).toHaveLength(0);
    expect(logger.enabled("debug")).toBe(false);
  });

  test("with / withName 是不可变派生：作用域按 a/b 拼接", () => {
    const { sink, records } = sinkOf();
    const base = new LoggerDefault({ sink });
    const scoped = base.with({ "rpc.system": "jsonrpc" }).withName("rpc").withName("call");
    scoped.info("x");
    base.info("y");
    expect(records[0]?.scope).toBe("rpc/call");
    expect(records[0]?.attributes).toEqual({ "rpc.system": "jsonrpc" });
    expect(records[1]?.scope, "父 logger 不受派生影响").toBeUndefined();
  });

  test("error(Error)：正文是 message，异常信息走 semconv 字段", () => {
    const { sink, records } = sinkOf();
    const logger = new LoggerDefault({ sink });
    logger.error(new TypeError("boom"));
    expect(records[0]?.severity).toBe("error");
    expect(records[0]?.body).toBe("boom");
    expect(records[0]?.attributes).toMatchObject({
      "error.type": "TypeError",
      "exception.message": "boom",
    });
    expect(String(records[0]?.attributes?.["exception.stacktrace"])).toContain("at ");
  });

  test("error(string)：只写正文，不造假的异常字段", () => {
    const { sink, records } = sinkOf();
    const logger = new LoggerDefault({ sink });
    logger.error("http 500");
    expect(records[0]?.body).toBe("http 500");
    expect(records[0]?.attributes).toBeUndefined();
  });

  test("event(name) 落 eventName", () => {
    const { sink, records } = sinkOf();
    new LoggerDefault({ sink }).event("http request", { "http.request.method": "GET" });
    expect(records[0]?.eventName).toBe("http request");
    expect(records[0]?.severity).toBe("info");
  });

  test("没装接收侧时全部空转（业务照跑）", () => {
    const logger = new LoggerDefault();
    expect(logger.enabled("error")).toBe(false);
    expect(() => {
      logger.error(new Error("x"));
    }).not.toThrow();
  });
});
