// web-access：`Web` 契约 + 两个实现（搜索、抓取）+ 装配模块 + 工具行。
//
// 包根**不聚合** `./contract`（跨面转出会把宿主实现拖进前端 bundle）：契约走 `@morlay/dsh-web-access/contract`。
export * from "./web.service.ts";
export * from "./web-search-deepseek.service.ts";
export * from "./web-fetch-http.service.ts";
// 工具行（`ToolWeb`）：宿主能力服务住包根（`server/` 只放端点实现与 api 注册行）。
export * from "./tool-web.service.ts";
export * from "./web-search-ollama.service.ts";
export * from "./web-search-ollama.provider.ts";
