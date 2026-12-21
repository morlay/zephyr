# 桌面开发者模式与主进程 Inspector

状态：已实现——`DevMode` / `InspectorPort` / 菜单动作都在代码里。
上行：[桌面壳功能面](./20261111-桌面壳功能面.md)
关联：[桌面壳功能面](./20261111-桌面壳功能面.md) · [桌面功能面](../../../.agents/designs/20261114-desktop功能面.md) · [本层如何验证](../../../.agents/standards/HOW_TO_VERIFY.md)

## 背景与问题

打包形态默认不留调试面，排查又要能一键打开，开关状态必须跨重启。约束：`electron` 是可选 peer，`DevMode` 与 `InspectorPort` 都不依赖 electron；跨 realm 的 CDP inspector 不是这件事。范围：`packages/zephyr-desktop/zephyr-desktop-shell/src/`（调试面、菜单、窗口），以及它读写的 userData 标记。非目标：跨 realm 的 CDP inspector（上游 `@deepseek-ai/dsh-experimental-inspector` 那套：Host Worker + 多 realm + Client 只读 Sources）——我们只有一个主进程和一个页面。

## 现状事实

1. **开发者模式**：`src/dev-mode.ts` 的 `DevMode`（`enabled` / `set(enabled)` / `onChange(listener)`）与 `DEV_MODE_ARG = "--zephyr-debug"`、`DEV_MODE_MARKER = "debug"`；三源合并（`ZEPHYR_DESKTOP_DEBUG=1` / `--zephyr-debug` / `<userData>/debug` 标记）与持久化都在这里。
2. **只读投影**：`src/debug.ts` 的 `shellDebugOf(source)` 给 `ShellDebug`（日志与渲染 console 用）。
3. **Inspector 接缝**：`src/inspector.ts` 的 `InspectorPort` 契约（`open(options?)` / `close()` / `readonly opened` / `readonly address`）、`nodeInspectorOf()` 适配器（`node:inspector`）、`DEFAULT_INSPECTOR_PORT = 9229`、`devtoolsAddressOf(websocketUrl)`；只绑 `127.0.0.1`。
4. **菜单与接线**：`src/menu.ts` 的视图菜单——`role` 项之外的自造项是「开发者模式」（`CmdOrCtrl` → ⌘⇧D / Ctrl+Shift+D，`DEV_MODE`）与 Inspector 两项（开 / 复制地址），关时视图菜单只剩「开发者模式」一项；`src/dev-tools.ts` 的 `devToolsOf(input)` 把点击接到 `DevMode` 与 `InspectorPort`；`src/app.ts` 的 `openWindow` 不调用 `toggleDevTools`。
5. **日志**：`shell-entry.log` 记「开发者模式 开」与 Inspector 的真实地址；打不开时菜单项标灰 + 一行原因。

## 设计与边界

1. **开发者模式是可变的运行时状态**（不是只读值）：来源三合一（`ZEPHYR_DESKTOP_DEBUG=1` / `--zephyr-debug` / `<userData>/debug` 标记），运行期可切，切换即写标记。理由：Finder 双击启动没有环境变量也没有参数，「打包后能开」只能靠应用内入口。
2. **接口收在 `DevMode`**：`enabled` / `set(enabled)` / `onChange(listener)`，持久化在它里面；`ShellDebug` 保留为它的只读投影。理由：三源合并、持久化、订阅收在一处；删掉它，这些会散到 `app.ts` 与 `menu.ts`。
3. **一个入口三个来源**：视图菜单里一个勾选项（`⌘⇧D` / `Ctrl+Shift+D`），点了即时生效并写标记；`--zephyr-debug` 与标记文件仍可作为启动来源。理由：菜单是唯一的运行期写口。
4. **Inspector 是一个接缝**：`InspectorPort`（`src/inspector.ts`）——`open(options?)` / `close()` / `readonly opened` / `readonly address`；适配器 `nodeInspectorOf()`（`node:inspector`）。理由：运行期可开可关；只绑 `127.0.0.1`；换一份实现即可脱离真端口。
5. **Inspector 端口缺省 `9229`，被占则顺延**（与 `WebServer` 同一条规矩），真实地址打到 `shell-entry.log` 并可从菜单复制。理由：同一台机器上常同时开多份；端口冲突不该是错误。
6. **菜单按状态重建**：开发者模式开 → 视图菜单出现 Reload / DevTools /「打开主进程 Inspector」（勾选）/「复制 Inspector 地址」；关 → 收起并关掉 Inspector。理由：两个能力并列、各有开关，互不绑架。
7. **DevTools 不自动打开**：开发者模式只让菜单项出现（`toggleDevTools`），开不开由人决定。理由：它是独立窗口，模式一开就拖上一个只是噪音。

```mermaid
flowchart LR
 Env["ZEPHYR_DESKTOP_DEBUG / --zephyr-debug / userData/debug"] --> DevMode["DevMode<br/>合并 + 持久化 + 订阅"]
 DevMode --> Debug["ShellDebug<br/>只读投影"]
 DevMode --> Menu["menuTemplateOf"]
 Menu -->|toggleInspector| DevTools["dev-tools.ts 接线"]
 DevTools --> Inspector["InspectorPort → node:inspector"]
```

1. **`DevMode`** 拥有：三源合并、运行期切换、持久化（userData 标记）、订阅；不拥有：菜单怎么画、窗口怎么开；依赖方向：无（值对象，可直接 new）；接缝：`DevMode` 值对象（`enabled` / `set` / `onChange`）。
2. **`InspectorPort`** 拥有：开关主进程 inspector、端口分配与回收、地址；不拥有：菜单项文案、日志落盘；依赖方向：→ `node:inspector`；接缝：`NodeInspector`（换实现不碰 `node:inspector`）。
3. **菜单 / 窗口** 拥有：据 `DevMode` 与 `InspectorPort` 渲染、响应点击；不拥有：状态本身；依赖方向：← 上面两个；接缝：`menuTemplateOf(input)`（已是纯函数）。

## 接口与契约

1. **`DevMode`**（`src/dev-mode.ts`）：`readonly enabled: boolean`；`set(enabled: boolean): void`（即时生效并写 userData 标记）；`onChange(listener): () => void`（退订）；`DEV_MODE_ARG = "--zephyr-debug"`、`DEV_MODE_MARKER = "debug"`。
2. **`ShellDebug`**：`shellDebugOf(source)` 的只读投影。
3. **`InspectorPort`**（`src/inspector.ts`）：`open(options?)` / `close()` / `readonly opened` / `readonly address`；`nodeInspectorOf()` 适配器；`DEFAULT_INSPECTOR_PORT = 9229`、被占则顺延；`devtoolsAddressOf(websocketUrl)`；只绑 `127.0.0.1`。
4. **菜单动作**：`menuTemplateOf(input)` 的自造项「开发者模式」（`CmdOrCtrl` → ⌘⇧D / Ctrl+Shift+D）与 Inspector 两项（开 / 复制地址）；`devToolsOf(input)` 把点击接到两个接缝。
5. **日志与失败模式**：真实地址进 `shell-entry.log`，菜单文案带出；打不开（端口全占）→ 菜单项标灰 + 日志一行原因，不弹窗、不退出；退出时 `quit()` 关 Inspector（不残留端口）。

契约变更：无

## 行为与边界

1. **启动读三源** → `DevMode.enabled`；菜单据此渲染。
2. **点「开发者模式」** → 写 userData 标记 → `onChange` 触发菜单重建（不重开窗口）。
3. **点「打开主进程 Inspector」** → `InspectorPort.open()` → 真实端口进日志、菜单文案显示地址；再点关闭。
4. **关开发者模式** → 关 Inspector、收起开发项、清空菜单里的地址。
5. **退出**：`quit()` 里关 Inspector（不残留端口）。
6. **失败**：Inspector 打不开（端口全占）→ 菜单项标灰 + 日志一行原因，不弹窗、不退出。

## 验收与验证

1. 打包形态无参数启动：视图菜单没有 Reload / DevTools / Inspector。
2. 点一次开发者模式：菜单出现开发项、userData 标记写出、重建菜单后仍为开。
3. 带 `--zephyr-debug` 启动：开发者模式为开、菜单里出现开发项，`shell-entry.log` 里出现 `开发者模式 开`。
4. 打开 Inspector：端口可连、只绑 `127.0.0.1`、地址出现在返回值与日志行，菜单文案带出真实地址。
5. 关开发者模式：`opened` 为 `false`、端口不再监听。
6. 退出不残留监听：进程退出后端口不再监听。
7. 开发者模式为开时创建窗口**不**自动打开 DevTools：`src/app.ts` 的 `openWindow` 没有这次调用；真机门（见[本层如何验证](../../../.agents/standards/HOW_TO_VERIFY.md)）看窗口上方没有多出 DevTools。

## 取舍

1. **启动参数叫 `--debug`**：否——Electron 会先拿 Node 的开关表过一遍 argv，`--debug` 命中只对 Node 有效的 `node --debug`，进程在入口求值前就退（真机读数 `[DEP0062]`）；叫 `--zephyr-debug` 之后与 `ZEPHYR_DESKTOP_*` 的环境变量前缀也对得上。
2. **做上游那套跨 realm CDP**（Host Worker + Client 只读 Sources）：否——我们只有一个主进程和一个页面；将来若要在页面里断点调试 Client 代码，那是另一份设计。
3. **固定 Inspector 端口 9229**：否——同机常开多份，端口冲突不该是错误；地址要能复制给 Chrome DevTools，所以要回写真实端口（与 `WebServer` 同一条规矩）。

## 风险、已知限制与未决问题

1. **开发者模式切换时不重开窗口**：DevTools 与菜单即时生效，但已注入的渲染 console 订阅只在窗口创建时挂一次，所以「开模式后立刻看到历史 console」不会发生；要做就改成可重挂。
2. **未决问题**：无。
