# @morlay/agent-use

agent 的浏览器与桌面使用能力：两条 MCP 服务器行，把 `agent-browser` 与 `agent-desktop` 两个 MCP server
注册到本部署的 `mcpManager`（设置页「插件」分节的「连接器」组里能看到它们）。一行一个类，本包不实现任何工具。

## 安装

1. `pnpm add @morlay/agent-use`。
2. 机器上装两个 MCP server 的 bin：`agent-browser`（浏览器）与 `agent-desktop`（桌面）。

## 快速上手

把 `provideAgentUse()` 展开进装配清单，两条行一起装：

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideAgentUse } from "@morlay/agent-use";

await bootstrapApplication({ providers: [...provideAgentUse()] });
```

## 配置

改某一行的配置用 `configure(实现类, patch)`，当 feature 传给装配函数（`command` / `args` / `env`）：

```ts
import { configure } from "@morlay/zephyr";
import { AgentBrowserUse, provideAgentUse } from "@morlay/agent-use";

provideAgentUse(configure(AgentBrowserUse, { args: ["mcp", "--headed"] }));
```

## 出口

- **`.`** _包根_：装配函数 `provideAgentUse`，两个行类 `AgentBrowserUse` / `AgentDesktopUse`。没有别的子路径。

## 兼容性与要求

1. 缺 bin 不失败：连接失败由上游 `failOnStartupError` 缺省 `false` 处理，这一行照常激活，只是没有工具。
2. 两条行各注册自己的 server（`agent_browser` / `agent_desktop`），工具名不互相遮蔽；装配里没有 `mcpManager` 时只跳过注册、不失败。
3. 上游版本：`node -p "require('./package.json').engines.dsh"` 给出的范围必须满足；此外没有额外的 Node 约束。

## 深入

- 两条行注册到 `mcpManager` 的形状与设置页「连接器」组见[设置页插件分节与追加分组](../../../packages/zephyr/zephyr-ui/.agents/designs/20261224-设置页插件分节与追加分组.md)。
- 维护者看[扩展层规则](../AGENTS.md)：域边界、命令与记录。

## 许可

MIT（见[许可文件](../../../LICENSE)）。
