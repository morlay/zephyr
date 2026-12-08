// attachment 域的包根：行 + 装配模块。
//
// **不聚合 `./contract`**：包根带的是服务实现与装配函数，都拖宿主依赖；消费方要契约类型只走
// `@morlay/dsh-attachment/contract`，否则引一次包根就把宿主实现带进前端 bundle。
//
// `AttachmentError` 随契约一起转出：契约里的 `isAttachmentError` 是**类型谓词**，判它需要这个类，
// 消费方（含测试假件）不该为此直接依赖上游包。
export { AttachmentError } from "@deepseek-ai/dsh-attachment";
export * from "./attachment-store.service.ts";
export * from "./attachment.provide.ts";
