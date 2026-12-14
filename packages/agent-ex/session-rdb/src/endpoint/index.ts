// better-session 的 **RPC 面**（`@morlay/session-rdb/endpoint`）：组契约 + 两端共用的请求/响应形状 +
// 配平算法。
//
// 与 `contract/` 的分界：那里是**进程内端口**（随包根导出）；这里是**远程面**与两端共用的值/类型。
// 浏览器半（`./ui`）只从这里取，不引包根——包根聚合了宿主实现。
// 域码是两端共用的**稳定面**（浏览器半的文案映射按码分派）：形状家在 `contract/`，这里转出一份。
export type { SessionStoreFailure } from "../contract/session-failure.contract.ts";
export { SessionStoreError } from "../contract/session-failure.contract.ts";
export * from "./session-admin.endpoint.ts";
export * from "./session-edit.endpoint.ts";
// 配平算法（两端都要的纯函数）在这里；**数据层原语**（会话日志的读写面）走
// `@morlay/session-rdb/contract`——在这里转出等于给同一批符号造第二个 home。
export * from "./balance.ts";
// 切点 / 重放范围 / 闭合的计算（票 01）：纯函数，端点与用例直接喂日志。
export * from "./cut.ts";
// 重放的内容能不能投回 wire（`prompt` 只收 base64 / 上传回执）：宿主在**截断之前**判它，浏览器半在投递时用它。
export * from "./replay-content.ts";
