# @morlay/zephyr-desktop-bundle

[`@morlay/zephyr-cli`](../../zephyr/zephyr-cli/README.md) 的桌面插件：给 `zephyr` 加上 `desktop dev` 与 `desktop bundle` 两个子命令，把一个工作区打成静态、无签名的桌面应用目录。壳是另一个包 [`@morlay/zephyr-desktop-shell`](../zephyr-desktop-shell/README.md)。

## 安装

```sh
pnpm add -D @morlay/zephyr-desktop-bundle
```

`electron` 与 `electron-builder` 是**可选 peer**：不装也能把插件装进工作区，真到跑桌面子命令时才提示缺哪一个。

## 快速上手

在工作区配置里内联展开（这就是「插件」的全部接线）：

```ts
import { provideDesktopBundle } from "@morlay/zephyr-desktop-bundle";

export default {
  server: { entry: "./src/server.ts" },
  client: { entry: "./src/client/index.html" },
  desktop: {
    id: "ai.deepseek.zephyr.custom-next",
    name: "Zephyr Custom",
    window: { width: 1280, height: 800 },
  },
  plugins: [...provideDesktopBundle()],
} satisfies ZephyrConfig;
```

```sh
zephyr desktop dev       # 在 Electron 壳里跑工作区
zephyr desktop bundle    # 先构建，再打一个应用目录
zephyr desktop bundle --install   # 打完装进系统应用目录
```

## 配置

- **`desktop.id`** _string_（必填）：反向域名，同时是应用根目录名（`<appData>/<desktop.id>`）。
- **`desktop.name`** _string_（必填）：显示名，也是产品的 `productName`。
- **`desktop.icon`** _string_：svg 或 png；给了就生成三平台图标，不给用 Electron 默认图标。
- **`desktop.window`** _{ width, height, minWidth, minHeight }_：第一次启动的尺寸，之后由用户拖动决定。

命令行参数：`desktop dev --user-data-dir <目录>` 分开多个工作区的浏览器 profile；`desktop dev --remote-debugging-port <端口>` 显式开渲染进程的 CDP 端口（排查前端性能时给 Chrome DevTools 或 `chrome-devtools-mcp --browserUrl=http://127.0.0.1:<端口>` 接；只绑回环地址，`0` = 自动选端口）；`desktop bundle --install` 装进系统应用目录。

## 对外入口

- **`.`**：`provideDesktopBundle()`（装配面）、`electronBuilderConfigOf()`（配置推导）、`Packager` / `PackagerDefault` / `PackResult`、三个命令类。
- **`./testing`**：`FakePackager`——编排用例的替身。

## 兼容性与要求

- Node ≥ 24.11.0；`@morlay/zephyr-cli` 与 `@morlay/zephyr-desktop-shell` 跟随本仓发布线。
- 产物是**不签名的应用目录**（`mac.identity: null`）：不产安装包、不带自动更新；宿主闭包里的 `.ts` 由 [`@morlay/dsh-oxc-node`](../../boot/dsh-oxc-node/README.md) 现场转译。
- 桌面侧的浏览器数据（页面存储、窗口状态、快捷键）在 `<appData>/<desktop.id>/electron`，与宿主的数据根分开放；删一边不影响另一边。

## 深入

能力边界见[设计 桌面功能面](../.agents/designs/20261114-desktop功能面.md)；打包链、`userData` 目录契约与验收口径见[打包链与部署值](./.agents/designs/20261221-打包链与部署值.md)。
