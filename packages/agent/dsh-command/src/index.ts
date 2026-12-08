// command 的包根：默认实现 + 装配模块。
//
// 两半各有出口：宿主半 `./server`（RPC 契约与实现、同进程端口实现），浏览器半 `./ui`（store / 位置 / 视图）。
// `./contract` 的符号**不从包根转出**：包根同时带服务实现与装配函数（那些拖宿主依赖），
// 浏览器半引一次包根就把它们带进前端 bundle。要取契约 / 端点类型就走 `./contract` / `./endpoint` 出口
// （`just lint` 的 `zephyr-faces(cross-face-reexport)` 判的就是这一条）。
export * from "./command-registry.service.ts";
