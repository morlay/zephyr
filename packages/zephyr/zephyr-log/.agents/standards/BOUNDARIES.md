# zephyr-log：边界与判据

日志与跨度的框架层语汇；OTLP 序列化与 sdk 装配留在实现里，公开面不出现任何 `@opentelemetry/*` 类型。见[日志与跨度的设计与取舍](../designs/20261205-日志与跨度.md)。

## 边界

1. **写一条记录的顺序固定**：`enabled` 门槛 → 合并派生字段 → 惰性值 `toJSON()` 求值 → `structuredClone` 快照 → `LogSink.log`。记录即快照：之后业务改原对象，已记录的日志不变。
2. **唯一的进程级全局是 OTel 的 context manager**（跨 `await` 传播 active span），只由 `TracerDefault` 设一次。
3. **环境差异只在 `LogExporter`**：stdout 的 text / json、collector、console、内存收集都在这一层；格式的选择归 `ZEPHYR_LOG_FORMAT`。
4. **本包不 import 任何 `node:*`**：`host.name` 这类平台事实经构造参数的 `resource` 给。
5. **span 目前不输出**：processor 已显式注册（`DropSpanProcessor`，跑 `onStart` / `onEnd`），exporter 还没接。

## 判据

1. 本包用例：`pnpm exec vitest run packages/zephyr/zephyr-log`（从仓库根）。
2. 公开面不泄漏 OTel 类型：产物 `.d.mts` 里 `rg opentelemetry` 零命中。
