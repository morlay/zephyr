// 组件面：官方 `ui-primitives` 的组件 + 本包组件与布局原语。
//
// 只放 components：机制（slots / 主题 / 字典 / 布局服务…）在 `@morlay/zephyr-ui/ui`，
// 令牌与契约在 `@morlay/zephyr-ui/contract`。
export * from "@deepseek-ai/dsh-client-ui-primitives/client";
export * from "./components/components/index.ts";
export * from "./components/layouts/index.ts";
// `Button` 是本包包装版（官方那份 + 文字不换行）：两个星号导出之间必须显式点名，否则判成歧义。
export { Button, type ButtonProps, type ButtonTone } from "./components/components/index.ts";
