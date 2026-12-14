# @morlay/zephyr-log

日志与跨度的**框架层语汇**：`Logger` / `LogSink` / `LogExporter` / `Tracer` / `Span`；
OTLP 的序列化、sdk-logs 与 sdk-trace 的装配留在实现里，对外不出现任何 `@opentelemetry/*` 类型。

## 安装

```sh
pnpm add @morlay/zephyr-log
```

## 快速上手

```ts
// 装配（宿主入口里已由 provideLoggerExporter() 带上）
const providers = [LogSinkDefault, LoggerDefault, TracerDefault];

// 函数式：显性 ctx，作用域靠不可变派生
ctx.log.event("http request", { "url.path": req.path });
const scoped = ctx.extend({ log: ctx.log.withName("rpc") });
scoped.log.warn("参数校验失败");

// 跨度：嵌套自动成父子，日志自动带 traceId/spanId
ctx.trace.withSpan("rpc.call", async (span) => {
  span.setAttribute("rpc.system", "jsonrpc");
  return call();
});
```

## 环境变量

1. **`ZEPHYR_LOG_FORMAT`** _`text` | `json`_：记录格式；缺省开发态 text、生产态 json（一行 OTLP Logs）。
2. **`ZEPHYR_LOG_LEVEL`** _`debug`_：设 `debug` 放开到 DEBUG，其余按 INFO。

## 对外入口

只有包根一个出口：

1. **`Logger`** _令牌 `log`_：`debug` / `info` / `warn` / `error` / `event`、`enabled`、`with` / `withName` 派生。
2. **`LogSink`** _令牌 `logSink`_：接收侧接缝，`enabled(level)` 与 `log(record)`。
3. **`LogExporter`**：出口，stdout（text / json）、collector、console、测试替身。
4. **`Tracer` / `Span` / `TaskSpan`** _令牌 `trace`_：`withSpan(name, fn)` 与 `startSpan(name)`；`Span` 只露 `setAttribute` / `setError`。
5. **默认实现**：`LoggerDefault` / `LogSinkDefault` / `TracerDefault` / `LineLogExporter`。

## 兼容性与要求

1. `@opentelemetry/*` 的版本由 `pnpm-workspace.yaml` 的 catalog 统一给。
2. 平台事实经构造参数的 `resource` 给（`host.name` 等）；本包不 import 任何 `node:*`。

## 深入

- 分层、记录的不变量与上游兼容点：[日志与跨度：自己的语汇，OTel 做实现](./.agents/designs/20261205-日志统一到OTel日志语义.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
