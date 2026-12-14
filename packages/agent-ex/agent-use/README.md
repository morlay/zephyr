# @morlay/agent-use

agent 的浏览器与桌面使用能力：两条 MCP 客户端行，把 `agent-browser` 与 `agent-desktop` 的 MCP server
接进工具面。一行一个类，本包不实现任何工具。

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

只有一条：改某一行的 Config 用 `configure(实现类, patch)`，当 feature 传给装配函数。

```ts
import { configure } from "@morlay/zephyr";
import { AgentBrowserUse, provideAgentUse } from "@morlay/agent-use";

provideAgentUse(configure(AgentBrowserUse, { args: ["mcp", "--headed"] }));
```

## 出口

- **`.`** _包根_：装配函数 `provideAgentUse`，两个行类 `AgentBrowserUse` / `AgentDesktopUse`。没有别的子路径。

## 兼容性与要求

1. 缺 bin 不失败：上游 `failOnStartupError` 默认 `false`，缺 bin 时这一行照常激活，只是没有工具。
2. 两条行各连自己的 server（`agent_browser` / `agent_desktop`），工具名不互相遮蔽。
3. 上游版本：`node -p "require('./package.json').engines.dsh"` 给出的范围必须满足；此外没有额外的 Node 约束。

## 链接

- 维护者看[扩展层规则](../AGENTS.md)：域边界、命令与记录。
- 许可：[MIT](../../../LICENSE)。
