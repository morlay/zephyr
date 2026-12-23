# @morlay/dsh-terminal

上游实验包 `@deepseek-ai/dsh-experimental-terminal-bundle`（持久终端注册表 + 侧栏终端后端 + 六个 PTY 工具）的三条宿主装配行：
注册表发布 `terminals` 服务、面板行把终端后端挂进侧栏并注册用户终端的两个只读工具、工具行给模型六个 PTY 工具。

## 安装

```sh
pnpm add @morlay/dsh-terminal
```

## 快速上手

```ts
import { provideTerminal } from "@morlay/dsh-terminal";
```

三条行都是 `fromCordis` 的适配行：注册表行发布上游自己的服务名 `terminals`，另两条行的产出全是副作用（后端注册、工具注册、提示段）。
浏览器半（右栏终端标签「终端」）不在这里，归 `@morlay/dsh-shell/ui` 的 `SidebarTerminalSlots`——缺它就只有工具、看不到终端。

## 配置

- **不加 `configure`**：配置走上游 schema 默认值（`mount` 不给 config 时上游按 `Config` schema 补）。
- **面板行的平台值**：`TerminalPanelDefault.defaultConfig.preferredShells` 补的是上游 `terminal-bundle` 的 `cordis.patch.yml`——win32 上 `['pwsh', 'powershell']`，其它平台 `[]`（交给执行环境默认 shell）。
- **宿主半按名字给的依赖**：注册表行不交 deps；面板行五个：`terminals` / `terminalController` / `sandboxPolicy` / `tools` / `systemPrompt`；工具行四个：`terminals` / `tools` / `systemPrompt` / `workingDirectory`。缺谁在装配期点名。

## 对外入口

1. `.`：`provideTerminal()` 与三条行 `TerminalRegistryDefault` / `TerminalPanelDefault` / `TerminalToolDefault`。
2. `./contract`：契约面（`Terminals` / `TerminalSessionId`）。
3. 模型面工具：`terminal_open` / `terminal_send` / `terminal_read` / `terminal_signal` / `terminal_close` / `terminal_list`；面板行另加用户终端只读工具 `user_terminal_list` / `user_terminal_read`（`readUserTerminals` 默认开）。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）；`@deepseek-ai/dsh-terminal-panel` 与 `@deepseek-ai/dsh-tool-terminal` 在 `packages/experimental/`，发布不等于提升，没有稳定性承诺。
- 面板行要 `terminalController` 行（`@morlay/dsh-shell` 的 `provideShellServer()`）在场；那一行自己还要 `subprocess` / `sandboxPolicy` / `workingDirectory` / `typert`。
- 那一行的令牌是**端点契约** `TerminalEndpoint`（`fromCordis` 的第一参），上游 `terminalController` 只是它 `super(ctx, 'terminalController', …)` 发布在 cordis store 上的名字；本仓没有给 `TerminalController` 契约单独立行的提供者，所以面板行注 `TerminalEndpoint`、按上游的注入名交回 deps。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、构建与记录在哪。
- 许可：[MIT](../../../LICENSE)。
