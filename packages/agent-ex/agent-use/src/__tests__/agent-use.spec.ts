// 装配面守护：两条行把各自的 MCP 服务器注册到 `mcpManager`（设置页「连接器」组的两个入口），
// 名字 / 命令 / 参数正确、`configure` 改得到、缺 `mcpManager` 时装配不失败、卸载时注销。
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { McpManager } from "@morlay/dsh-agent/contract";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { AgentBrowserUse, AgentDesktopUse, provideAgentUse } from "@morlay/agent-use";

/** 记录注册调用的替身管理器（真管理器会去起子进程，这里只判行的行为）。 */
class FakeMcpManager {
  readonly registered: { name: string; entry: unknown }[] = [];
  readonly disposed: string[] = [];

  register(name: string, entry: unknown): () => void {
    this.registered.push({ name, entry });
    return () => {
      this.disposed.push(name);
    };
  }
}

describe("agent-use 的两条 MCP 服务器行", () => {
  test("注册到 mcpManager：agent_browser 与 agent_desktop，命令与参数正确，卸载时注销", async () => {
    const manager = new FakeMcpManager();
    const app = await bootstrapApplication({
      providers: [{ provide: McpManager, useValue: manager }, ...provideAgentUse()],
      timeoutMs: 8_000,
    });
    expect(manager.registered).toEqual([
      {
        name: "agent_browser",
        entry: { transport: "stdio", command: "agent-browser", args: ["mcp"] },
      },
      {
        name: "agent_desktop",
        entry: { transport: "stdio", command: "agent-desktop", args: ["mcp"] },
      },
    ]);
    await app.dispose();
    expect([...manager.disposed].sort()).toEqual(["agent_browser", "agent_desktop"]);
  });

  test("configure 改命令 / 参数 / 环境变量：注册的条目跟着变，另一条不受影响", async () => {
    const manager = new FakeMcpManager();
    const app = await bootstrapApplication({
      providers: [
        { provide: McpManager, useValue: manager },
        ...provideAgentUse(
          configure(AgentBrowserUse, {
            args: ["mcp", "--headed"],
            env: { AGENT_BROWSER_SESSION: "ci" },
          }),
          configure(AgentDesktopUse, { command: "/opt/agent-desktop" }),
        ),
      ],
      timeoutMs: 8_000,
    });
    expect(manager.registered).toEqual([
      {
        name: "agent_browser",
        entry: {
          transport: "stdio",
          command: "agent-browser",
          args: ["mcp", "--headed"],
          env: { AGENT_BROWSER_SESSION: "ci" },
        },
      },
      {
        name: "agent_desktop",
        entry: { transport: "stdio", command: "/opt/agent-desktop", args: ["mcp"] },
      },
    ]);
    await app.dispose();
  });

  test("没有 mcpManager 的装配：两条行照常起来（注册跳过），不失败", async () => {
    const app = await bootstrapApplication({ providers: [...provideAgentUse()], timeoutMs: 8_000 });
    expect(app.get(AgentBrowserUse)).toBeInstanceOf(AgentBrowserUse);
    expect(app.get(AgentDesktopUse)).toBeInstanceOf(AgentDesktopUse);
    await app.dispose();
  });
});
