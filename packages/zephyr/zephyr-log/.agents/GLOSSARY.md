# zephyr-log（日志与跨度）

框架层的日志与跨度语汇：`Logger` / `LogSink` / `LogExporter` / `Tracer` / `Span`；上层写记录、装配面只换出口（消费）。`@opentelemetry/*` 的序列化与 sdk 装配留在实现里，对外不出现上游类型。
上下文边界见仓库根 [定义权地图](../../../../.agents/GLOSSARY-MAP.md)。

## 术语

### 记录与出口

**记录**：
一条日志（OTLP Logs 语义）：级别、消息或事件名、属性、作用域与 traceId / spanId。**记录即快照**：进 sink 前属性先求值（惰性的 `toJSON()`）再 `structuredClone`，之后业务改原对象不影响已记录的值。
事件名走 `event(name, attributes)`；记录只在 `LogSink.log(record)` 上。见[日志与跨度：自己的语汇，OTel 做实现](./designs/20261205-日志统一到OTel日志语义.md)。

**出口**：
`LogExporter`：把一批记录 + 一份 resource 送到哪里——stdout 的 text / json、collector、console 或测试替身；换一个出口就把记录接走。
_避免使用_：后端、sink（`LogSink` 是接收侧接缝，不是出口）

**日志出口 `logSink`**：
`LogSink` 契约，令牌 `logSink`：接收侧接缝——`enabled(level)` 与 `log(record)`；实现持 sdk 的 provider 与阈值，不拥有格式化与出口选择。
见[日志与跨度：自己的语汇，OTel 做实现](./designs/20261205-日志统一到OTel日志语义.md)。
