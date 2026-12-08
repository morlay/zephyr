// 子进程域的包根：默认实现。
//
// 上游 `@deepseek-ai/dsh-subprocess` 是独立包（`Context` 键 `subprocess`），本域因此独立成包：
// 起进程的能力（沙箱执行器 / ptc / 打开方式 / 产物）都从这里取，不经 `dsh-shell`——
// shell 是「用什么 shell 跑」，subprocess 是「怎么起进程」，两件事各有 owner。
//
// **不聚合 `./contract`**：包根带的是服务实现与装配函数，都拖宿主依赖；消费方要契约只走
// `@morlay/dsh-subprocess/contract`，否则引一次包根就把宿主实现带进前端 bundle。
export * from "./subprocess.service.ts";

// 装配函数在 `./subprocess.provide.ts`（本包没有 ui 面，root 不出 `provideXxx`）；
// `./server` 出口只把它转出去（本包没有 `src/endpoint/`，所以没有 `server/` 那一面）。
