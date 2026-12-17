# @morlay/zephyr-desktop-shell

zephyr 桌面应用的 Electron 壳：窗口与状态、产品菜单、单实例、导航规则、preload 桥与生命周期都在一个进程里。它由 [`@morlay/zephyr-desktop-bundle`](../zephyr-desktop-bundle/README.md) 打进应用目录，一般**不需要单独装**。

## 安装

```sh
pnpm add -D @morlay/zephyr-desktop-bundle
```

壳跟着 bundle 一起进来；`electron` 是**可选 peer**，由工作区那一份提供。

## 快速上手

两种形态都由桌面子命令起，不需要手工调用壳：

```sh
zephyr desktop dev       # 开发形态：页面走工作区 dev server，壳只当浏览器
zephyr desktop bundle    # 打包形态：启动器算好部署值再加载壳，页面与宿主同进程
```

想让窗口、菜单、导航这些纯逻辑在别处复用（或用例里断言），可以直接引用 `.` 出口的那些函数。

## 配置

- 窗口的初始尺寸来自工作区配置的 `desktop.window`；之后的位置、尺寸与最大化状态存在 `<userData>/window-state.json`。
- 快捷键配置存在 `<userData>/shortcuts.json`，页面侧存储存在 `<userData>/storage.json`。
- `userData` 的位置**不归壳算**：由 bundle 一处算出、经 `ZEPHYR_DESKTOP_USER_DATA` 递进来。
- 开发者模式可在视图菜单里切换（`⌘⇧D` / `Ctrl+Shift+D`），打开后视图菜单多出 Reload / DevTools / 主进程 Inspector 两项。
- 渲染进程的远程调试（CDP）默认不开：开发者模式下视图菜单的「打开远程调试端口」会带 `--remote-debugging-port=0` 重启（再点一次关掉）；也可用 `ZEPHYR_DESKTOP_REMOTE_DEBUGGING_PORT=<端口>` 或命令行 `--remote-debugging-port=<端口>` 显式开（Chromium 只绑回环地址）。「复制远程调试地址」给出 `http://127.0.0.1:<端口>`（`0` 时实际端口读 `<userData>/DevToolsActivePort`），给 Chrome DevTools 或 `chrome-devtools-mcp --browserUrl=…` 接。

## 对外入口

- **`.`**：`windowFrameOf` / `windowOptionsOf` / `DEFAULT_WINDOW_SIZE`、`windowStateOf` / `loadWindowState` / `saveWindowState` / `WINDOW_STATE_FILE`、`menuTemplateOf`、`navigationPlanOf`、`focusWindowOf`、`shellDebugOf`、`deploymentLineOf`、`ElectronLike` 类型。
- **`./main`**：Electron 主进程入口（`main` 指它的产物 `dist/main.mjs`）。
- **`./preload`**：窗口的桥——`__DSH_DIRECTORY_PICKER__` / `__DSH_STORAGE__` / `dshDesktop`（含内嵌浏览器的 `browser` 面）与 `<html data-platform data-titlebar>`。
- **`./storage-backend`**：页面侧存储后端工厂 `desktopStorageBackend()`（给 `@morlay/zephyr-app/ui` 的 `installStorageShim`）。

## 兼容性与要求

- Node ≥ 24.11.0；`electron` 是可选 peer，壳不静态依赖它的类型包。
- 渲染进程没有 node 权限（`contextIsolation: true`、`nodeIntegration: false`）；窗口 `sandbox` 关着，因为 preload 与主进程入口走同一条 ESM 构建链（sandboxed preload 只认 CJS）。
- 打包形态的运行期日志写在 `shell-entry.log`（打包后的应用没有 stderr）；macOS 在 `~/Library/Logs/zephyr-desktop/`。

## 深入

窗口、菜单、桥与生命周期的边界见[设计 桌面壳功能面](./.agents/designs/20261111-桌面壳功能面.md)。
