# 桌面开发者模式与主进程 Inspector

状态：已实现——`DevMode` / `InspectorPort` / 菜单动作都在代码里，判据见第四节。
范围：`packages/zephyr-desktop/zephyr-desktop-shell/src/`（调试面、菜单、窗口），以及它读写的 userData 标记。
非目标：跨 realm 的 CDP inspector（上游 `@deepseek-ai/dsh-experimental-inspector` 那套：Host Worker + 多 realm + Client 只读 Sources）——我们只有一个主进程和一个页面。
关联：[桌面两包与单进程壳](../../../zephyr-desktop-bundle/.agents/designs/20261110-桌面两包与单进程壳.md)、[桌面功能面](../../../zephyr-desktop-bundle/.agents/designs/20261114-desktop功能面.md)、[桌面壳功能面](./20261111-桌面壳功能面.md)。

## 一、决定

1. **开发者模式是可变的运行时状态**（不是只读值）：来源三合一（`ZEPHYR_DESKTOP_DEBUG=1` / `--zephyr-debug` / `<userData>/debug` 标记），运行期可切，切换即写标记。理由：Finder 双击启动没有环境变量也没有参数，「打包后能开」只能靠应用内入口。
2. **接口收在 `DevMode`**：`enabled` / `set(enabled)` / `onChange(listener)`，持久化在它里面；`ShellDebug` 保留为它的只读投影（日志与渲染 console 用）。理由：三源合并、持久化、订阅收在一处；删掉它，这些会散到 `app.ts` 与 `menu.ts`。
3. **一个入口三个来源**：视图菜单里一个勾选项（`⌘⇧D` / `Ctrl+Shift+D`），点了即时生效并写标记；`--zephyr-debug` 与标记文件仍可作为启动来源。理由：菜单是唯一的运行期写口。
4. **Inspector 是一个接缝**：`InspectorPort`（`src/inspector.ts`）——`open(options?)` / `close()` / `readonly opened` / `readonly address`；适配器 `nodeInspectorOf()`（`node:inspector`）。理由：运行期可开可关；只绑 `127.0.0.1`；测试用假适配器，不必真开端口。
5. **Inspector 端口缺省 `9229`，被占则顺延**（与 `WebServer` 同一条规矩），真实地址打到 `shell-entry.log` 并可从菜单复制。理由：同一台机器上常同时开多份；端口冲突不该是错误。
6. **菜单按状态重建**：开发者模式开 → 视图菜单出现 Reload / DevTools /「打开主进程 Inspector」（勾选）/「复制 Inspector 地址」；关 → 收起并关掉 Inspector。理由：两个能力并列、各有开关，互不绑架。
7. **DevTools 不自动打开**：开发者模式只让菜单项出现（`toggleDevTools`），开不开由人决定。理由：它是独立窗口，模式一开就拖上一个只是噪音。

## 二、模块边界与接口

1. **`DevMode`** 拥有：三源合并、运行期切换、持久化（userData 标记）、订阅；不拥有：菜单怎么画、窗口怎么开；依赖方向：无；接缝：值对象（测试直接 new）。
2. **`InspectorPort`** 拥有：开关主进程 inspector、端口分配与回收、地址；不拥有：菜单项文案、日志落盘；依赖方向：→ `node:inspector`；接缝：`NodeInspector`（假适配器用于测试）。
3. **菜单 / 窗口** 拥有：据 `DevMode` 与 `InspectorPort` 渲染、响应点击；不拥有：状态本身；依赖方向：← 上面两个；接缝：`menuTemplateOf(input)`（已是纯函数）。

```mermaid
flowchart LR
  Env["ZEPHYR_DESKTOP_DEBUG / --zephyr-debug / userData/debug"] --> DevMode["DevMode<br/>合并 + 持久化 + 订阅"]
  DevMode --> Debug["ShellDebug<br/>只读投影"]
  DevMode --> Menu["menuTemplateOf"]
  Menu -->|toggleInspector| DevTools["dev-tools.ts 接线"]
  DevTools --> Inspector["InspectorPort → node:inspector"]
```

## 三、行为与边界

- 启动读三源 → `DevMode.enabled`；菜单据此渲染。
- 点「开发者模式」→ 写 userData 标记 → `onChange` 触发菜单重建（不重开窗口）。
- 点「打开主进程 Inspector」→ `InspectorPort.open()` → 真实端口进日志、菜单文案显示地址；再点关闭。
- 关开发者模式 → 关 Inspector、收起开发项、清空菜单里的地址。
- 退出：`quit()` 里关 Inspector（不残留端口）。
- 失败：Inspector 打不开（端口全占）→ 菜单项标灰 + 日志一行原因，不弹窗、不退出。

## 四、验收判据

1. 打包形态无参数启动：视图菜单没有 Reload / DevTools / Inspector：`src/__tests__/menu.spec.ts`（夹具渲染 `menuTemplateOf`，断言这几项不存在）。
2. 点一次开发者模式：菜单出现开发项、userData 标记写出、重建菜单后仍为开：`src/__tests__/dev-mode.spec.ts`（临时目录测持久化与订阅）。
3. 命令行带 `--zephyr-debug` 启动：开发者模式为开、菜单里出现开发项：`src/__tests__/dev-mode.spec.ts` 注入 argv + 真机跑一次（`shell-entry.log` 里 `开发者模式 开`）。
4. 打开 Inspector：端口可连、只绑 `127.0.0.1`、地址出现在返回值与日志行：`src/__tests__/inspector.spec.ts`（真 `node:inspector` 起随机端口连一次）+ `src/__tests__/dev-tools.spec.ts`（假适配器测菜单文案）。
5. 关开发者模式：Inspector 关闭、端口释放：同上，断言 `opened === false` 且端口不再监听。
6. 退出不残留监听：进程退出后 `lsof` 无记录：评审人工（要真机窗口 + 进程退出）。
7. 开发者模式为开时创建窗口**不**自动打开 DevTools（菜单里的 `toggleDevTools` 仍在）：`src/app.ts` 的 `openWindow` 没有这次调用；真机看窗口上方没有多出 DevTools。

## 五、取舍

1. **启动参数叫 `--debug`**：Electron 会先拿 Node 的开关表过一遍 argv，`--debug` 命中只对 Node 有效的 `node --debug`，进程在入口求值前就退（真机读数 `[DEP0062]`）；叫 `--zephyr-debug` 之后与 `ZEPHYR_DESKTOP_*` 的环境变量前缀也对得上。
2. **做上游那套跨 realm CDP**（Host Worker + Client 只读 Sources）：我们只有一个主进程和一个页面；将来若要在页面里断点调试 Client 代码，那是另一份设计。
3. **固定 Inspector 端口**：地址要能复制给 Chrome DevTools，必须回写真实端口（与 `WebServer` 同一条规矩）。

## 六、不做与已知债

1. **开发者模式切换时不重开窗口**：DevTools 与菜单即时生效，但已注入的渲染 console 订阅只在窗口创建时挂一次，所以「开模式后立刻看到历史 console」不会发生。要做就改成可重挂，现在不做。
