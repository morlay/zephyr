# @morlay/zephyr-log

日志与跨度的**框架层语汇**：我们的 `Logger` / `LogSink` / `LogExporter` / `Tracer` / `Span` 一行不缺，
OTLP 的序列化、sdk-logs 与 sdk-trace 的装配留在实现里。对外**不出现任何 `@opentelemetry/*` 类型**。

## 公开面

| 名字 | 是什么 |
| --- | --- |
| `Logger`（令牌 `log`） | 业务面：`debug/info/warn/error/event`、`enabled`、`with` / `withName` 派生 |
| `LogSink`（令牌 `logSink`） | 接收侧接缝：`enabled(level)` + `log(record)`；实现持 sdk 的 provider |
| `LogExporter` | 出口（环境差异只在这里）：stdout（text/json）、collector、console、判据替身 |
| `Tracer` / `Span` / `TaskSpan`（令牌 `trace`） | 跨度面：`withSpan(name, fn)`（回调）与 `startSpan(name)`（跨事件，`end(run)` 返回耗时）；`Span` 只露 `setAttribute` / `setError` |
| `LineLogExporter` / `LogSinkDefault` / `LoggerDefault` / `TracerDefault` | 默认实现（装配用） |

## 用法

```ts
// 装配（宿主入口里已经由 provideLoggerExporter() 带上）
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

写一条记录的顺序是：`enabled` 门槛 → 合并派生字段 → 惰性值 `toJSON()` 求值 → `structuredClone` 快照 → `LogSink.log`。
**记录即快照**：之后业务改原对象，已记录的日志不变。

## 环境差异

- 格式：开发态 text（人读）、生产态 json（一行 OTLP Logs），`ZEPHYR_LOG_FORMAT` 覆盖；
- 出口：换 `LogExporter`（默认 `LineLogExporter` 写 stdout）；版本统一由 `pnpm-workspace.yaml` 的 catalog 给（本仓为准）；
- 平台事实：`host.name` 这类经构造参数的 `resource` 给（本包不 import 任何 `node:*`）。

唯一的进程级全局是 OTel 的 context manager（跨 `await` 传播 active span），只由 `TracerDefault` 设一次。

span 的 processor 已显式注册（`DropSpanProcessor`，跑 `onStart`/`onEnd`），**exporter 还没接**：span 目前只提供 context 与生命周期，不输出。

## 设计

[日志与跨度：自己的语汇，OTel 做实现](./.agents/designs/20261205-日志统一到OTel日志语义.md) —— 分层、
记录的不变量、上游 `ctx.logger` 的兼容点、依赖锁代际与判据。
