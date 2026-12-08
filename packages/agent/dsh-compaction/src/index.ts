// compaction 域的包根：引擎行 + 命令行 + 装配模块。
//
// 包根**不聚合** `./contract`（跨面转出会把宿主实现拖进浏览器 bundle）：契约走 `@morlay/dsh-compaction/contract`。
export * from "./compaction.service.ts";
export * from "./basic.service.ts";
export * from "./basic.provide.ts";
export * from "./image-offload.service.ts";
export * from "./tool-result-pruner.service.ts";
export * from "./command.service.ts";
export * from "./command.provide.ts";
