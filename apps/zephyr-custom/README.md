# zephyr-custom

本仓的示例工作区：一份宿主清单 + 一份浏览器清单 + 一份工作区配置，`just custom dev` 起的就是它。

## 安装

在仓库根跑：`mise install` 装工具链，`just dep` 装依赖。

## 快速上手

```sh
just custom dev      # 开发形态：装配、HMR、端口与退出码都归 zephyr CLI
```

其余命令：`just custom build`（打一份可分发应用）、`just custom preview`（只吃已有产物）、
`just custom desktop`（桌面开发）、`just custom bundle`（桌面打包）。

## 配置

唯一配置面是 `zephyr.config.ts`：

- **`server.entry`** _string_：宿主入口，导出 `providers`。
- **`client.entry`** _string_：页面入口 HTML；**`client.vite`** 是构建用的解析规则片段（alias / define / 装饰器）。
- **`desktop`**：桌面壳的 id / 名称 / 图标 / 窗口尺寸。
- **`dataDir`** _string_：数据根；`"workspace"` 落在工作区的 `.dsh-store`。
- **`dev.hmr`**：客户端 vite 热更与服务端换树两半；临时切换用 `ZEPHYR_HMR_CLIENT` / `ZEPHYR_HMR_SERVER`。
- **`plugins`**：往 CLI 追加命令的插件；桌面命令来自 `provideDesktopBundle()`。

## 入口

- **`src/server.ts`**：宿主入口，导出 `providers(mode)`，只交清单。
- **`src/zephyr.provide.ts`**：`customProvidersOf({ profileDir, dataDir, defaultWorkingDirectory })`，数组顺序即装配顺序。
- **`src/client/client.provide.ts`**：浏览器半清单 `appClientProviders(...features)`。
- **`src/client/app-boot.ts`**：浏览器侧入口，`bootstrapClient` 只在这里调一次。

## 兼容性与要求

1. 需要仓库锁定的 Node 与 pnpm（[版本与工具链](../../mise.toml)）。
2. 桌面闭包由 `pnpm deploy` 按应用依赖取，壳里的 TS loader（`@morlay/dsh-oxc-node`）也按这条解析。

## 链接

- 维护者看[装配层规则](../AGENTS.md)：目录与分层、清单与部署值、怎么验证。
- 许可：[MIT](../../LICENSE)。
