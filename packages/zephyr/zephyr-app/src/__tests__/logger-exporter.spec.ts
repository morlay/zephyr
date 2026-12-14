// 日志出口的判据：上游 printf 语义原样保留（兼容层不改调用方）、级别门槛、cordis message 的映射、
// 以及装配后「一条消息恰好一行」这条端到端事实。
//
// 附栈是为了排查被吞掉的失败（监听器抛错只剩一句 message）：栈进**属性**（`code.stacktrace`），
// 正文保持一句话——正文里塞多行栈会让一行日志看起来像崩溃。
// 映射那条咬的是「既有 `logger.*` 调用点一行不改也产出同构记录」。
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  logEntryOf,
  logLevelsOf,
  logStackOf,
  logTextOf,
  type CordisLogMessage,
} from "../logger-exporter.service.ts";
import { provideLoggerExporter } from "../logger-exporter.provide.ts";
import { isRecord } from "@morlay/zephyr-app/contract";

/**
 * 一条 cordis message 的最小形状（真实的 `Message` 还带 `sn` / `ts` / `fiber`，判据用不到）。
 * @param args - printf 参数。
 * @param type - 记到哪一级。
 * @param name - logger 作用域。
 * @returns 可交给 `logEntryOf` 的消息。
 */
function messageOf(
  args: unknown[],
  type: CordisLogMessage["type"] = "info",
  name = "spec",
): CordisLogMessage {
  // 级别与 type 同域（上游 `_method` 成对写入）：0=ERROR / 1=WARN / 2=INFO / 3=DEBUG。
  const level = { error: 0, warn: 1, info: 2, debug: 3 }[type];
  return { args, type, level, name };
}

describe("日志出口：上游 printf 语义", () => {
  test("%s / %d 按上游 formatter 展开", () => {
    expect(logTextOf(messageOf(["装配完成 %s，端口 %d", "ok", 3080]))).toBe(
      "装配完成 ok，端口 3080",
    );
  });

  test("%o 按上游口径 JSON 化（不是 util.inspect）", () => {
    expect(logTextOf(messageOf(["配置 %o", { port: 3080 }]))).toBe('配置 {"port":3080}');
  });

  test("%% 是字面量百分号，不吞下一个参数", () => {
    expect(logTextOf(messageOf(["完成度 100%%"], "info", ""))).toBe("完成度 100%");
  });

  test("首参是 Error 时正文里展开它的栈（上游语义：错误在哪抛的）", () => {
    const line = logTextOf(messageOf([new Error("boom")], "error", ""));
    expect(line.startsWith("Error: boom")).toBe(true);
    expect(line).toContain("at ");
  });

  test("info / debug 不附调用点栈", () => {
    expect(logStackOf(messageOf(["调试"], "debug"))).toBeUndefined();
  });

  test("警告与错误附调用点栈（每一帧一行缩进，进属性而不是正文）", () => {
    const message = messageOf(['agent "x": 监听器抛错'], "warn");
    expect(logTextOf(message), "正文只有一句话").toBe('agent "x": 监听器抛错');
    const stack = logStackOf(message);
    expect(stack).toContain("at ");
    expect(stack?.includes("\n")).toBe(true);
  });

  test("开关关掉时连警告也不附栈", () => {
    expect(logStackOf(messageOf(["只是警告"], "warn"), false)).toBeUndefined();
  });
});

describe("日志出口：级别门槛与映射", () => {
  test("默认门槛是 INFO（上游 LoggerLevel.INFO = 2）", () => {
    expect(logLevelsOf({}).default).toBe(2);
  });

  test("ZEPHYR_LOG_LEVEL=debug 放开到 DEBUG", () => {
    expect(logLevelsOf({ ZEPHYR_LOG_LEVEL: "debug" }).default).toBe(3);
  });

  test("cordis message → 记录：type 决定级别，作用域单独一格，栈进属性", () => {
    const error = logEntryOf(messageOf(["boom"], "error", "spec"));
    expect(error.severity, "error 就是 error 级").toBe("error");
    expect(error.body, "正文就是那条消息（不带栈）").toBe("boom");
    expect(error.scope, "作用域交给出口拼成 log.logger").toBe("spec");
    expect(error.attributes?.["code.stacktrace"], "栈是属性").toBeTypeOf("string");

    expect(logEntryOf(messageOf(["warn"], "warn")).severity).toBe("warn");
    expect(logEntryOf(messageOf(["info"], "info")).severity).toBe("info");
    expect(logEntryOf(messageOf(["debug"], "debug")).severity).toBe("debug");
    expect(
      logEntryOf(messageOf(["x"], "info", "")).scope,
      "没有作用域就不写这一格",
    ).toBeUndefined();
  });
});

describe("日志出口：装配", () => {
  test("一条 cordis 消息恰好写一行 JSON；行卸载后不再写", async () => {
    const previous = process.env["ZEPHYR_LOG_FORMAT"];
    process.env["ZEPHYR_LOG_FORMAT"] = "json";
    const lines: string[] = [];
    const rawWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = (chunk: unknown): boolean => {
      lines.push(String(chunk));
      return true;
    };
    const app = await bootstrapApplication({ providers: [...provideLoggerExporter()] });
    try {
      app.ctx.logger.info("装配完成 %s", "ok");
      expect(lines, "一条消息一行").toHaveLength(1);
      const parsed: unknown = JSON.parse(lines[0] ?? "null");
      if (!isRecord(parsed)) throw new TypeError("[spec] 日志行不是 JSON 对象");
      expect(parsed["body"]).toBe("装配完成 ok");
      expect(parsed["severityText"]).toBe("INFO");
      const attributes = parsed["attributes"];
      const resource = parsed["resource"];
      expect(
        isRecord(attributes) ? attributes["log.logger"] : undefined,
        "作用域落成 log.logger",
      ).toBeTypeOf("string");
      expect(isRecord(resource) ? resource["service.name"] : undefined).toBe("zephyr");
      const written = lines.length;
      await app.dispose();
      // 卸载后再写：exporter 已被摘掉，一行都不该新增（重挂时不会写两遍）。
      app.ctx.logger.info("卸载后不该再写");
      expect(lines).toHaveLength(written);
    } finally {
      process.stdout.write = rawWrite;
      if (previous === undefined) delete process.env["ZEPHYR_LOG_FORMAT"];
      else process.env["ZEPHYR_LOG_FORMAT"] = previous;
    }
  });
});
