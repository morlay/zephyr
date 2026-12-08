// upload 域的包根：宿主侧的行。
//
// 包根**不聚合** `./contract` / `./server`：契约走 `@morlay/dsh-upload/contract`（远程面在 `./endpoint`，
// 装配函数在 `./server`）。跨面转出会把宿主实现拖进前端 bundle。
export * from "./file-upload-store.service.ts";
