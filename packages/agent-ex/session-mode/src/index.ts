// session-mode 的**包根**：契约 + 默认实现 + 它们依赖的纯函数与数据表。
//
// 规范：root 出「契约聚合 + 默认实现」（`dsh-workspace` / `dsh-skill` 同形）；装配函数在 `./server`
// （宿主半，只出服务相关的）与 `./ui`（浏览器半）；两端共用的形状与纯函数在 `./contract`（`./endpoint`
// 再把它们转出一次，因为出口是对外契约）。

// 默认实现：五个同进程端口。
export * from "./session-mode.service.ts";
export * from "./session-scope.service.ts";
export * from "./context-assembler.service.ts";
export * from "./tool-guidance.service.ts";
export * from "./language-reminder.service.ts";

// 默认实现依赖的纯函数与数据表：模式归一化、清单来源、persona、PTC 骨架与 describe、按步送达、覆盖规则文本。
export * from "./modes.ts";
export * from "./mode-sources.ts";
export * from "./mode-store.ts";
export * from "./session-mode-store.ts";
export * from "./persona.ts";
export * from "./per-agent.ts";
export * from "./defaults.ts";
export * from "./ptc-describe.ts";
export * from "./ptc-sdk.ts";
export * from "./reminder.ts";
export * from "./rules.ts";
export * from "./system-remainder.ts";
export * from "./session-mode.projection.ts";

// 工具说明的渲染与分组推导：签名块（`renderToolsDeclaration`）与组 key（`guidance.section` 规范化）。
export { TOOLS_SDK_INTERFACE, renderToolKey, renderToolsDeclaration } from "./guidance/groups.ts";
export * from "./guidance/tool-groups.ts";

// 本包订阅的上游事件（`agent/*` / `system-prompt/assemble`）：不是会话域事件，留本地。
export * as Events from "./events.ts";
// 宿主半的**唯一装配入口**：通道 / 收口 / 工具说明 / 模式本体 / REST 端点行。
// 细分行（`provideContextAssembler`）只在 `provideSessionMode()` 内部组合，不转出；
// 只做 headless 的部署用 `provideSessionMode(without(SessionModeEndpointDefault))`。
export { provideSessionMode } from "./session-mode.provide.ts";
export { ContextChannel } from "./context-assembler.provide.ts";
