# 浏览器与桌面操作

把 `agent-browser` 与 `agent-desktop` 两个 MCP server 注册到连接器，让智能体能操作浏览器与桌面应用。

## 带来什么

- 两个连接器：设置页「插件」分节的「连接器」组里能看到 `agent_browser` 与 `agent_desktop`。
- 工具面由这两个 MCP server 提供，本插件不实现任何工具。

## 怎么用

启用前在机器上装好两个 bin：`agent-browser`（浏览器）与 `agent-desktop`（桌面）。

缺 bin 不会让宿主起不来：连接失败按上游缺省处理，行照常激活，只是没有工具。
要改 `command` / `args` / `env`，改本 profile 里 `agent-use` 行的 `config`。

## 边界

- 两条行各注册自己的 server，工具名不互相遮蔽。
- 关掉本插件后两个连接器与它们的工具一起消失。
