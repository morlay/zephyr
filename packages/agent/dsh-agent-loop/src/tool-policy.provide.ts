import { configure, provide } from "@morlay/zephyr";
import { McpResourcesDefault } from "@morlay/dsh-agent";
import { RepeatToolReminder } from "./repeat-tool-reminder.service.ts";
import { TimeoutPolicy } from "./timeout-policy.service.ts";

// 工具**调用生命周期**上的三条行：重复提醒、调用超时、MCP 资源。
//
// 它们都不是工具本身（工具定义在上游插件里），所以没有自己的注册表。MCP 资源行**有**契约
// （`mcpResources`，上游 `dsh-mcp-resources` 的投影）：它在清单里装的是实现类
// `McpResourcesDefault`（`extends fromCordis(McpResources, McpResourceRuntime)`）。
// **清单里不许装契约抽象类**：装配器会 instantiate 它并按契约名 `reflect.provide` 一个空壳，
// 消费方（上游 `registerServerContext`）随即读到 `mcpResources.register is not a function`。
//
// 装配位置**这一票不动**（都还在应用根）：它们内部用 `agent.ctx` / `scopeOf(ctx)` 把状态按 agent
// 分开。按 scope 装配（`@AgentScoped()`）要连着它们的消费方一起量，见
// `packages/agent/.agents/designs/20261118-per-agent装配的scope分派.md` 的「现状事实」4（分派结论）。
export const provideToolPolicy = provide(
  [RepeatToolReminder, TimeoutPolicy, McpResourcesDefault],
  // 配置走 `configure`：`Config` 的类型只在 patch 上推导（写进条目会放宽、拼错字段不报）。
  [configure(RepeatToolReminder, { thresholds: [3, 5, 8], argumentsPreviewChars: 500 })],
);
