// ptc 域的包根：运行时行 + 执行器行 + 装配模块。
//
// 包根**不聚合** `./contract`（跨面转出会把宿主实现拖进浏览器 bundle）：契约走 `@morlay/dsh-ptc/contract`。
export * from "./ptc-runtime.service.ts";
export * from "./tool-executor.service.ts";
export * from "./ptc.provide.ts";
export { apply, jsonSchemaToTs } from "@deepseek-ai/dsh-tool-registry-ptc";
