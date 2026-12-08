// tool-policy 域的局部闭环：真 `repeat-tool-reminder` / `tool-call-timeout-policy` /
// `compaction-image-offload` / `mcp-resources` 四条行 + 真工具注册表与会话栈。
//
// 四条行都是「挂在工具调用生命周期上的策略」，不登记工具：判据只能是「它们要的依赖真的都在、
// 并且行装得上」——其中 MCP 资源行有契约 `mcpResources`，用它当证据。
// **令牌是契约、清单装的是实现类**：装配器把行的面绑到契约令牌上（`bindFace`），所以这两条
// 断言分别钉住「契约令牌解析成上游服务面（`register` 在）」与「行本身也装上了」——只把契约抽象类
// 放进清单时装配器会 instantiate 它并注册一个空壳，前一条立刻红。
import { McpResources } from "@morlay/dsh-agent/contract";
import { Tools } from "@morlay/dsh-agent/contract";
import {
  AgentDirectoryDefault,
  McpResourcesDefault,
  SystemPromptDefault,
  ToolRegistryDefault,
} from "@morlay/dsh-agent";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { provideToolPolicy } from "../tool-policy.provide.ts";
import { bootstrapApplication, type App } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";

async function boot(): Promise<App> {
  const app = await bootstrapApplication({
    providers: [
      ...provideSession(),
      ...provideSessionProjection(),

      SystemPromptDefault,
      ToolRegistryDefault,
      AgentDirectoryDefault,
      ...provideToolPolicy(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return app;
}

describe("tool-policy 域", () => {
  test(
    "四条策略行装得上：MCP 资源行的契约令牌解析成上游服务面，工具注册表仍在",
    { timeout: 20_000 },
    async () => {
      const app = await boot();
      // 契约令牌拿到的是上游发布的服务面：`register` 正是消费方（`registerServerContext`）调的那一个。
      expect(typeof app.get(McpResources).register).toBe("function");
      expect(app.get(McpResourcesDefault)).toBeDefined();
      expect(app.get(Tools)).toBeDefined();
    },
  );
});
