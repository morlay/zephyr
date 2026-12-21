// shell 域的包根：行 + 装配模块。
//
// **不聚合 `./contract`**：包根带的是服务实现与装配函数，都拖宿主依赖；消费方要契约只走
// `@morlay/dsh-shell/contract`，否则引一次包根就把宿主实现带进前端 bundle。
export * from "./shell-env.service.ts";
// `terminal` 是**端点契约的服务端实现**（`extends fromCordis(TerminalEndpoint, TerminalController)`），
// 按三层表归 `./server`（`src/server/terminal.service.ts`），不在包根。
// 装配函数在 `./server`（本包有 ui 面：root 不出 `provideXxx`）。

// **`Subprocess` 不在这里**：上游 `@deepseek-ai/dsh-subprocess` 是独立包，本仓对应的是
// `@morlay/dsh-subprocess`（`/contract` 取契约、`/server` 取装配）。shell 是「用什么 shell 跑」，
// subprocess 是「怎么起进程」——两件事各有 owner。

// 上游 `@deepseek-ai/dsh-shell-env` **一个符号都不透传**：本包已出自己的两件契约（`ShellEnv` /
// `ShellExecutor`）、默认实现（`ShellEnvDefault`）与装配函数（`provideShellServer` / `provideShellUi`），
// 消费方要的都在这里面。上游独有的 `Config` / `ShellEnvRegistry` / `apply` / `inject` / `name` 没有消费方。
