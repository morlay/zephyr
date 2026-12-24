import { inject, Injectable, provide, type OnDispose, type OnInit } from "@morlay/zephyr";
import { McpManager } from "@morlay/dsh-agent/contract";

// 浏览器与桌面操作：两条 MCP 服务器行，注册到本部署的 `mcpManager`（设置页「连接器」组的列表读它）。
//
// 命令只写全局 bin 名（`agent-browser` / `agent-desktop`），装没装由 PATH 决定；连接失败不阻断装配
// （上游 mcp-client 的 `failOnStartupError` 缺省为 false，这一行照常激活、只是没有工具）。
//
// 为什么不用 `@McpClient`：那条行直接挂一个 `dsh-mcp-client` 实例，管理器看不见它（连接器组里没有这两个入口）；
// 注册到管理器后，它们的名字、命令与连接状态都在同一张列表里。

/** stdio 启动参数（两条行共用）。 */
const STDIO_ARGS = ["mcp"] as const;

/** 两条行共用的装配配置形状（`configure(行, {...})` 改的就是它）。 */
interface AgentUseRowConfig {
  readonly command?: unknown;
  readonly args?: unknown;
  readonly env?: unknown;
}

/**
 * 判据：值是不是一张表。
 * @param value - 候选值。
 * @returns 是表则为 `true`。
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 这一行的有效配置：默认值（命令 + `mcp` 参数）⊕ 装配面 `configure` 的 patch。
 * @param rowConfig - 装配面给的 patch。
 * @param command - 默认命令（全局 bin 名）。
 * @returns 交给 `mcpManager.register` 的服务器条目。
 */
function entryOf(rowConfig: unknown, command: string) {
  const patch: AgentUseRowConfig = isRecord(rowConfig) ? rowConfig : {};
  const env = isRecord(patch.env)
    ? Object.fromEntries(Object.entries(patch.env).map(([key, value]) => [key, String(value)]))
    : undefined;
  return {
    transport: "stdio" as const,
    command: typeof patch.command === "string" ? patch.command : command,
    args: Array.isArray(patch.args) ? patch.args.map(String) : [...STDIO_ARGS],
    ...(env === undefined ? {} : { env }),
  };
}

/** `agent-browser mcp` 那一行。 */
@Injectable()
export class AgentBrowserUse implements OnInit, OnDispose {
  private readonly manager = inject.optional(McpManager);

  private readonly entry: ReturnType<typeof entryOf>;

  private dispose: (() => void) | undefined;

  constructor(rowConfig?: unknown) {
    this.entry = entryOf(rowConfig, "agent-browser");
  }

  onInit(): void {
    this.dispose = this.manager?.register("agent_browser", this.entry);
  }

  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }
}

/** `agent-desktop mcp` 那一行。 */
@Injectable()
export class AgentDesktopUse implements OnInit, OnDispose {
  private readonly manager = inject.optional(McpManager);

  private readonly entry: ReturnType<typeof entryOf>;

  private dispose: (() => void) | undefined;

  constructor(rowConfig?: unknown) {
    this.entry = entryOf(rowConfig, "agent-desktop");
  }

  onInit(): void {
    this.dispose = this.manager?.register("agent_desktop", this.entry);
  }

  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }
}

/** 两条 MCP 服务器行的装配入口（注册到本部署的 `mcpManager`）。 */
export const provideAgentUse = provide([AgentBrowserUse, AgentDesktopUse]);
