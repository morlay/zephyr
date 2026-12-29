# 如何验证

通用规则（证据矩阵、失败处理、发布纪律）见根[如何验证](../../../../.agents/standards/HOW_TO_VERIFY.md)；这里只写桌面层的判据分工——纯函数判据、打包期冒烟、真机门。判据的措辞在记录里（[桌面两包与单进程壳](../designs/20261110-桌面两包与单进程壳.md)、[桌面功能面](../designs/20261114-desktop功能面.md)、[打包链与部署值](../../zephyr-desktop-bundle/.agents/designs/20261221-打包链与部署值.md)、[桌面壳功能面](../../zephyr-desktop-shell/.agents/designs/20261111-桌面壳功能面.md) 与两篇专题），这里不复制。

命令入口：`pnpm exec vitest run packages/zephyr-desktop`（两包回归）、`just lint`、`just audit`（结构与风格：值面 / 部署值读点 / 层方向）；红线与判据的总表在 [桌面域规则](../../AGENTS.md)（红线 1-5 + 判据 1-3）。

## 三层判据

1. **纯函数判据**（node，不起 Electron、不碰真机）：配置推导（`electronBuilderConfigOf`）、部署值（`appRootOf` / `userDataDirOf` / `page-port`）、窗口外观与选项、窗口状态、菜单模板、导航判据、聚焦顺序、文档标记、调试面投影与 Inspector 端口判定、`applyJsFlags`、内嵌浏览器 bridge 的台账 / 拒挂 / 开窗判据、快捷键桥与存储的读写——都能 `new` 或纯函数判。用例在 `zephyr-desktop-bundle/src/__tests__/` 与 `zephyr-desktop-shell/src/__tests__/`（文件与用例名不写进记录，随实现走）。
2. **打包期冒烟**（`runtime-smoke.ts`，在 `Packager.pack` 之后、真机之前）：三条——链接的 `realpath` 全在 `Resources/runtime` 内（相对 `.pnpm` 合法，逃逸才红）、清单依赖与必需模块能从闭包解析、`bootstrap.mjs` 在闭包自己的 loader 下加载得起来；任一不成立抛 `CliError` 进 `bundle.log`。**失败当场**，不靠真机补。
3. **真机门（人工门）**（[桌面域规则](../../AGENTS.md) 判据 3）：`just custom desktop` 起窗口、`just custom bundle` 出 `.app` 并能启动。桌面形态的端到端自动化不做——下面这些只有真机看得见，跑过的结果记在评审说明里。

## 真机门看什么

1. **起桌面与窗口**：起窗口且页面有内容；起两次只出现一个窗口，第二次把第一个抬到前台；拖动改尺寸 → 关窗 → 再起仍在该位置；输入框里 ⌘C / ⌘V 可用。
2. **导航与外部链接**：点外链在系统浏览器打开、页面停在原地。
3. **打包形态**：`just custom bundle` 出 `.app` 且能启动；菜单里没有 Reload / DevTools / Inspector（开发者模式为关时）；窗口上方没有多出 DevTools（开发者模式为开时）。
4. **开发者模式与主进程 Inspector**：点一次开发者模式菜单出现开发项、重建后仍为开；Inspector 端口可连、只绑 `127.0.0.1`、菜单文案带出真实地址；关开发者模式与退出后端口不再监听。
5. **内嵌浏览器**：打开浏览器 tab 能加载一个 https 站；页面里点一次外链由侧栏开新 tab；`navigator.permissions.query` 对摄像头 / 通知返回非 granted；退出后没有 guest 遗留连接。
6. **登录 shell 环境**：GUI 没有 `SHELL` 时回落账号登录 shell；改了采集规则后在未被沙箱包住的 macOS shell 里真机看一次。
7. **系统通知**：打包 `.app`（`desktop bundle --install`）里产生一条新待答通知 → 首次 macOS 弹授权提示，允许后通知弹出；未授权的拒绝原因在渲染进程控制台（`[notifications] 系统通知没有弹出来：…`）。`desktop dev` 用未签名的 Electron 二进制，通知不投递但同样留原因（`dev` 形态的系统通知是已知限制，见[桌面壳功能面](../../zephyr-desktop-shell/.agents/designs/20261111-桌面壳功能面.md)）。

## 未覆盖（有明确原因）

1. **`<webview>` 的真机行为**：挂载、权限与开窗目前只到「装配起来 + 类型通过」，真机门第 5 条还没跑过（见[内嵌浏览器面板](../../zephyr-desktop-shell/.agents/designs/20261117-内嵌浏览器面板.md) 的风险与未决）。
2. **主进程按键拦截**：未做，所以没有判据（见[桌面壳功能面](../../zephyr-desktop-shell/.agents/designs/20261111-桌面壳功能面.md) 的风险与未决）。
