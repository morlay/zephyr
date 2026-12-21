# vendor/patches

上游 `vendor/deepseek-harness` 的本地补丁（打补丁的顺序与理由在 [`../steps.ts`](../steps.ts)）。目录按**一组任务 / 一个主题**分，不按域分——**一个目录 = 一件事**。这张表回答四件事：叫什么、做什么、什么时候能删、**关联哪条债**。

「关联债」是这张表的主键：补丁之所以存在，要么是**等上游**（有债），要么是**构建适配的固有成本**（非债，写 `—`）。新增补丁必须同时立债或写明为什么不是债。

## `build-adaptation/` —— 让上游源码在本仓能跑

本仓的源码面口径与上游默认不同（根 tsconfig 开 `experimentalDecorators`、转译器只由部署侧注入、联邦产物按 ESM 具名面消费、测试环境里没有 `file://`）；这四条把差异挡在上游源码边上，不动上游的行为契约。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `build-adaptation/decorator-dual-protocol` | 上游写端的两套装饰器（typert `Remote` / cordis `Inject`）同时接受 TC39 与 legacy 两种调用约定（类型面同样），因为本仓根 tsconfig 开着 `experimentalDecorators` | 上游自己支持双协议时删 | —（构建适配，非债） |
| `build-adaptation/source-loader` | 上游 PTC `node-script` 子进程的源码面转译器只由部署侧注入（`DSH_SOURCE_LOADER`），缺了就抛出说清楚的错、不回落到 `tsx`；并带桌面部署接缝（`DSH_PTC_ELECTRON_RUN_AS_NODE` 时透传 `ELECTRON_RUN_AS_NODE`，否则子进程按应用启动） | 上游自己接受外部 loader 注入时删 | —（构建适配，非债） |
| `build-adaptation/subprocess-lazy-tsconfig-path` | 上游 `subprocess-local` 的 tsconfig 路径改成按需调用的小函数：`import.meta.url` 在 happy-dom 里是 `http://localhost/…`，加载期算路径会抛 | 上游把该路径改成惰性计算时删 | —（构建适配，非债） |
| `build-adaptation/rrule-namespace-import` | 上游 client 里 `import rrulePackage from 'rrule'` 跨联邦边界没有 default（`rrule` 的联邦产物只有 ESM 面，真机表现整页白屏），改命名空间导入，`rrulePackage.Weekday` 之类的用法照旧 | 上游改用命名空间导入（或产物提供 default）时删 | —（构建适配，非债） |

## `session-window-read/` —— 会话读路径窗口化

同一件事的两半：查询面先开「读多少」的口子（窗口读），能力层再开「从哪里构造」的口子（`baseSeq`），合起来才是「只读该读的那一段」。两条都全部可选、默认逐字节不变。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `session-window-read/session-window-observation` | 查询面（`session-query` + `api/session-controller`）：给 observation 与 `history` 开**可选**窗口读——`readColdSessionLog` 收范围、`windowLease` 不 prepare / 不进缓存（要投影时改读检查点行，缺行退回全量）、`paginate` 抽出 `paginateRange`、`session/page` 传窗口并在盖不住时显式多查一次；`follow` 的首帧走同一条窗口读（subscribe-before-read 的结构与 `snapshot` + 增量语义不变）；另含惰性 open 与权威地板 | 上游自己给 observation / history 开窗口读口时删 | [`20261201-全量观察契约下的读取与常驻成本`](../.agents/debts/20261201-全量观察契约下的读取与常驻成本.md) |
| ~~`session-window-read/session-base-seq`~~（**0.2.3-alpha.4 起已摘，文件不在仓里**） | 原本给能力层加可选 `baseSeq`：`Session.create` / `fromRestore` / `sessions.prepare` / `validateSessionLog` 透传，`seq` / `eventAt` / `snapshotEvents` 按绝对 seq 起算，`baseSeq > 0` 时区间完全在窗口之前的 replace 折成 append。**失效原因**：alpha.4 把日志数组从 `Session` 挪进了 `ReadonlyArraySessionData`（`core/session-data/src/data-array.ts`，全部按「事件从 seq 0 起」写），而 `SurfaceManager` 的 `baseSeq` 上游已自己做了（`core/session-store/src/surface.ts`）——补丁里最大那块反而不用移植 | 按关联债把 `baseSeq` 重做到数据面后重新登记；上游自己给 `prepare` / `SessionData` 开范围时彻底销账 | 同 `session-window-observation` |

## `session-payload-memory/` —— 会话 payload 的字符串 / 内存表示

会话日志里字符串怎么持有字节：一条从大 buffer 切出来的字符串会把那个 buffer 一起钉活，长会话因此只增不减。这组把字节还给字符串自己。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `session-payload-memory/session-log-string-flatten` | 持久化（`session-persistence`）的 `snapshotJsonValue` 保留字符串原值会钉住父 buffer；追加时再 `structuredClone` 一次，代价是每次 append 多一遍复制，换的是长会话有界 | 上游自己 flatten 字符串时删 | —（未立债：上游缺陷，已本地绕过） |

## `input-path-cost/` —— 输入路径上「每键一次」的成本（提问弹窗）

在提问弹窗里打字时，每敲一个字都有固定开销，实测大头是**样式失效范围**，两处：

- `ui-settings-general` 卡片分隔线的两条 `:has(~ …)` 前瞻（`:where(:not(:has(~ [data-slot-error], ~ [data-slot-item] > *)))`）
  带兄弟组合符，在 Blink 里把命中集挂成「任何后代变更都要重验」：composer 一次 DOM 变更 → `UpdateLayoutTree` 6788 元素 / 34ms
  （其中 93% 来自这一条），改成 `:nth-last-child(1 of [data-slot-error], [data-slot-item]:not(:empty))`（真实设置页 DOM
  命中集等价：旧 3 / 新 3，另一分支 0 / 0）→ 470 元素 / 6ms。
- 弹窗的 textarea 自己：React 19 的 `updateTextarea` 在只给 `value` 时每次变更写 `element.defaultValue = value`，
  Chromium 里这等于替换 `<textarea>` 的子文本节点（light-DOM childList 变更）；页面现有 113 条 `:has()` 规则（含
  `body:has(…)`）让祖先 `:has()` 失效把整页标脏，桌面实测按键 `UpdateLayoutTree` 1.6–1.8 万元素 / 70–100ms。给
  `AnswerField` 的 textarea 加常量 `defaultValue=""` 后 React 走「写常量」分支（空串赋值不产生子节点变更）→
  实测同样按键 15 元素 / ~3ms（删掉页面全部 113 条 `:has()` 也能降到 15，但那是上游全站样式，删任一半仍整页重算，
  故不动）。

未改：`.column[data-chat-motion] > :not([data-chat-motion]) { transition: … }` 每次 fold 切换重算 5181 元素（每行
transition 必须变，固有成本，不改行为）；`--dsh-composer-height` / `--dsh-conversation-viewport-height` 写 scrollBody
实测只重算 3–4 个元素。
其余三处同属输入路径：隐藏 mirror 改 `field-sizing: content`、草稿 store 落盘去抖（显式 opt-in，默认仍同步写）、
`ui-chat` 三处同步强制布局。本仓不跑上游 tests，补丁不改上游测试文件。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `input-path-cost/input-path-cost` | `ui-settings-general` 卡片分隔线 `:has(~ …)` 前瞻改 `:nth-last-child(1 of …)`（composer 一次 DOM 变更 6788→470 元素 / 34→6ms）；`ui-user-questions` 的 `AnswerField` 去掉隐藏 mirror 改 textarea `field-sizing: content`（6 行上限 `max-height: 144px`，block 变体 `calc(144px + 16px)`），并加常量 `defaultValue=""` 让 React 不再每键写 `element.defaultValue = value`（Chromium 下替换 textarea 子文本节点 → 祖先 `:has()` 失效 → 整页重算 16–18k 元素 / 70–100ms；改后 15 元素 / ~3ms）；`store` 的 `attachPersistence` 加显式 opt-in `persistDebounceMs`（只给提问草稿 200ms 尾沿写 + `pagehide` 补写，默认仍同步写）；`ui-chat` 去掉 pointerdown 的 `readTextSelection`、输入框冒泡的 `selectionchange`、`scrollToBottom` 冗余 `scrollMetrics` 三处同步强制布局 | 上游去掉兄弟 `:has()` 前瞻 / 答案框自撑高 / 落盘去抖 / 那三处同步读时删 | —（未立债：上游选择器与输入路径开销，已本地绕过） |

## `sidebar-toggle-recalc/` —— 侧边栏开关的样式重算（桌面 live 页面）

桌面 Electron（Chromium 156）下点一次侧边栏展开/收起，live 页面（DOM 5.4k–10k）出 4–7 帧 40–75ms 任务，每帧
`UpdateLayoutTree` 重算 5.1k–13k 元素 / 21–65ms。两条根因都是**每帧切继承型自定义属性**：

- **宽度轴**：动画期间主列宽每帧变，`ui-conversation` 两处 ResizeObserver 每帧往 `.body` 写
  `--dsh-conversation-column-width`（`ConversationWidthControls.tsx` 的 `publishWidths`）与
  `--dsh-conversation-viewport-width`（`ConversationContent.tsx` 的 seat observer）。两个输入本身不继承，但每次
  写入都改变 `.body` 上派生的**继承**属性 `--dsh-chat-content-width` / `--dsh-chat-end-inset` 的计算值；Chromium
  对「祖先上的继承型自定义属性值变化」会把整棵子树全部重算样式。实测：抑制这两处写后，`grid-template-columns`
  过渡帧的整树重算为 0（仅 Layout ~7ms）；把写入合并成尾沿 120ms 一次后，一次开关的大重算从 4–6 帧降到 1 帧
  （最终 flush）。初始挂载与 `onEnd` 仍立即写；`--dsh-composer-height` / `--dsh-conversation-viewport-height`
  属打字输入路径，仍立即写（延迟会改打字手感）。
- **`--dsh-frame-leading-clearance`**：`ui-layout` 的 `AppFrame.module.css` 在 `.frame[data-sidebar-collapsed]`
  （darwin 160px / fullscreen 84px）与 `.frame[data-sidebar-drawer]`（84px / darwin 160px / fullscreen 84px /
  `html:not([data-platform])` 48px）上设置这个继承属性，唯一消费者是 `ui-conversation` 的 `ConversationRoot.module.css`
  `.titleRow`（`padding-inline-start: max(0px, calc(var(...) - 20px))`）。切换它导致整页子树重算 5.7k–9k 元素 /
  31–48ms；实测把该属性在 `.frame` 上恒定后，单独切 `data-sidebar-collapsed` 的属性变更大重算为 0。补丁删掉
  变量，`.titleRow` 改为按同一组祖先属性直接写 `padding-inline-start`（0 / 140 / 64 / 28 / 140 / 64，与原先六种
  状态逐像素等价）。

未动：上游 `experimental/client-ui-forge` 的 ReviewPage 也读 `--dsh-frame-leading-clearance`（带 0px 回退），该包
不在本部署装配面；`ui-layout` 的 README 与 `src/client/index.ts` 注释仍提这个变量（文档面不在本补丁写区）。本仓
不跑上游 tests，补丁不改上游测试文件。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `sidebar-toggle-recalc/sidebar-toggle-recalc` | `ui-conversation` 两处宽度写入（`--dsh-conversation-column-width` / `--dsh-conversation-viewport-width`）合并成尾沿 120ms 一次（初始挂载 / `onEnd` / 两条高度变量仍立即写）；`ui-layout` 删掉 `.frame` 上切换的 `--dsh-frame-leading-clearance`，`ui-conversation` `.titleRow` 改按祖先属性直接写 padding（0 / 140 / 64 / 28 / 140 / 64） | 上游让宽度轴 / 窗口 chrome 让位不再每帧切继承自定义属性（或写入合并到过渡尾沿、clearance 换成不继承的直接规则）时删 | —（未立债：上游样式失效范围，已本地绕过） |

## `conversation-recalc-scope/` —— 面板 / 侧边栏开关的整页重算收窄

接 `sidebar-toggle-recalc/`：左侧边栏 collapse 降到 1 帧尾沿 flush 后，右侧边栏、会话面板、以及左侧 expand 仍有
整页 `UpdateLayoutTree`（live DOM ~11k 元素）：会话面板 toggle 3 帧 43–80ms（ULT 11.1k 元素 / 46–65ms ×3）；右侧
边栏 toggle 5–7 帧 56–86ms（ULT 11.1k / 44–59ms ×4–6 + 尾沿 flush ~45ms）。隔离证据：

- 递归删掉全部 113 条 `:has()` 规则后：会话面板降到 151–189 元素 / 2–5ms（任务 20ms）；右侧边栏只剩尾沿 flush
  （~25–31ms）。
- 单属性实验：改 `aria-expanded` / `hidden` / `data-session-panel-moving` / `data-session-panel-reserve` /
  `data-collapsed` 任一属性 → 整页 8.6k–9.1k 元素 / 40–52ms 重算；改 `data-foo` / `data-selected` / `title` /
  `tabindex` / class 不触发。
- 改 `.body` 上继承的 `--dsh-chat-end-inset`（0→348px）= 7.7k 元素 / 35–37ms；改 non-inherited 注册的
  `--dsh-chat-end-reserve` = 0；改 `.scrollBody` 的 `--dsh-composer-height` = 0。
- 给 flow item 注入 `content-visibility: auto; contain-intrinsic-size: auto 160px`：面板 ULT 11k→2.6k 元素 /
  46–65→14–29ms；右侧边栏 11k→2.5k / 14–18ms。`svg { contain: layout paint }` 完全无效。

补丁做两件事：

1. **流条目轻量虚拟化**：`ui-chat` `ChatView.module.css` 的 `.flowItem` 加 `content-visibility: auto;
   contain-intrinsic-size: auto 160px`（屏外子树跳过样式 / 布局 / 绘制，含内联 svg）。与上游未来 virtual-list 的
   关系：virtual-list 只挂视口附近条目后删本条。
2. **根级 `:has()` 锚点改成把标记镜像到被样式化元素自身 + 停止在 `.body` 上切 `--dsh-chat-end-inset`**：
   `ui-conversation` 的 `.scrollBody:has(...)`（moving / overscroll / scroll-anchor / composer-overlay）与
   `.root:has([data-conversation-composer-overlay])` 改为直接匹配宿主属性，由 `ChatView.tsx` / `SessionPanel.tsx` /
   `TrajectoryView.tsx` / `StatsView.tsx` 用布局 effect 镜像到最近的 `[data-conversation-scroll]` /
   `[data-conversation-content]` / aside 层（卸载清理）；`ui-session-panel` 的 `:has(.dockProbe[data-session-panel-reserve])`
   改为 `[data-conversation-content][data-session-panel-reserve]`（SessionPanel 镜像 reserve 到主体）；
   `ui-sidebar-browser` 的 `html:has([data-dockkit-pointer])` 改为 `html[data-dockkit-pointer]`（ui-dockkit 镜像到根，
   abort / 多指针按剩余标记清理）；`ui-sidebar` 的 `html[data-windows-titlebar]:has([data-sidebar-collapsed='true'])`
   切 `--dsh-windows-menu-start` 改为 `@property`（不继承、初始 48px）+ `SidebarRoot.tsx` 在 `windowsTitlebar && collapsed`
   时写 84px 到 html inline style（卸载清理）；`experimental/timeline` 的
   `body:has(.dsh-timeline[data-timeline-dock-open=true])` 三条改为 `body[data-timeline-dock-open='true']`（Panel 镜像到
   body）。`--dsh-chat-end-inset` 从 `.body` 继承变量改成就地写消费者：`ConversationContent.tsx` 的小控制器按同一
   公式算出 inset，写 scrollport 的 `padding-inline-end`、aside 层与两个 widthHandle 的 `--dsh-chat-end-inset`
   （输入读 `.body` inline 宽度属性，不强制布局；`style` / `data-session-panel-reserve` 等属性用 MutationObserver
   触发重算；reserve 常量 348 = SessionPanel 的 40 + 8 + 300）。CSS 里 `--dsh-chat-end-reserve-max` /
   `--dsh-chat-end-inset-resolved` 的 non-inherited 推导保留。

未动：各视图内部的小范围 `:has()`（面板 section、行、`flowItem:is(...)` 等，子树小）；上游 README 仍描述旧的
`:has()` 机制（文档面不在本补丁写区）。本仓不跑上游 tests，补丁不改上游测试文件。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `conversation-recalc-scope/conversation-recalc-scope` | `ui-chat` `.flowItem` 加 `content-visibility: auto; contain-intrinsic-size: auto 160px`（面板 ULT 11k→2.6k 元素 / 46–65→14–29ms，右侧边栏 11k→2.5k / 14–18ms）；`ui-conversation` / `ui-chat` / `ui-session-panel` / `ui-sidebar-browser` / `ui-sidebar` / `experimental/timeline` 的根级 `:has()` 锚点改为属性镜像到宿主自身（ChatView / SessionPanel / TrajectoryView / StatsView / pointer.ts / SidebarRoot / timeline Panel 各加布局 effect 镜像并清理）；`--dsh-chat-end-inset` 不再发布在 `.body` 上，改由 `ConversationContent.tsx` 控制器就地写 scrollport padding、aside 层与两个 widthHandle（7.7k 元素 / 35–37ms → 只有几个元素） | 上游自己把根级 `:has()` 锚点换成直接属性 / 不再在 `.body` 上切 `--dsh-chat-end-inset` / 接入 virtual-list 时删对应部分 | —（未立债：上游样式失效范围，已本地绕过） |

## `react-render-writes/` —— React 渲染期同步写 store / 初始化时机 / 无依赖数组的 effect

上游有三处会在 React **渲染期间**同步写 store（`publishRetention`、`ui-model-selection` 的 inject 工厂），或让一条「每次 render 都重跑」的 effect 反复 `setState`；本仓自己的订阅者（如 `DocumentTitle`）因此撞上「渲染中快照变化」，或直接撞上 `Maximum update depth exceeded`。三条都只挪时机 / 补依赖声明，不改写入语义。

`ui-theme` 的字体归一化**不在此列**：读到的值缺字段是「设置服务面没把 schema 默认值补齐」，补在消费方（`normalizeFontFamily` 收 `undefined`）正是把问题挪到来不及的一侧；归口在 `viewOf` / `SettingSchema`（`packages/agent/dsh-setting`）。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `react-render-writes/session-retention-batched` | `api/session-controller` 的 client 里 `publishRetention` 在渲染期被调到，同步写 store 触发 React「Cannot update a component while rendering a different component」→ 写入批处理到微任务 | 上游把该写入改成微任务批处理时删 | —（未立债：上游缺陷，已本地绕过） |
| `react-render-writes/menu-anchor-effect-deps` | `ui-primitives` 的 `Menu`：「把外部 anchor 发布成 `externalAnchor` state」这条 effect 缺依赖数组——每次 render 都重跑并写一次 state，被常驻挂载的位置用到（输入区模型选择、右栏 guide 菜单、命令弹层触发器）就 `Maximum update depth exceeded` → 补 `[open, portal, anchorRef, anchorName]`（**只列这条 effect 真读的外部值**：`setExternalAnchor` 是 setState 不算依赖，`anchorName` 的值只随 `menuId` 变，body 不读 `exiting` / `returnFocus` / `externalAnchor`；紧随其后那条 inert/hidden observer effect 的六值 deps 是**另一条** effect，本来就同形，不是这处的修法）。**报错 label 落在 `[session-controller] subscriber failed:` 是通知器 `notifySubscribers` 的 try/catch 吞了异常，label 不是违规者** | 上游给这条 effect 补 deps（判据：带 `setProperty('anchor-name', anchorName)` 的那条 `useEffect` 收尾出现依赖数组；0.2.3-alpha.3 与上游主干 `2d84a78994` 仍无）或改成回调 ref / setState 函数式更新时删 | —（未立债：上游缺陷，已本地绕过） |
| `react-render-writes/model-selection-deferred-sync` | `ui-model-selection` 的 inject 工厂在渲染期跑，构造里的 `syncInputs()` 同步写 store 触发同一个报错 → 首次同步推到微任务 | 上游把首次同步改成微任务时删 | —（未立债：上游缺陷，已本地绕过） |

## `web-host-seams/` —— 本仓替换上游 web 层与宿主面

本仓的 web 层与宿主装配是自己的（`apps/zephyr-custom`，默认 PTC）：把宿主读工具注册项的私有口放开。原先「摘掉上游 browser 认证」那条已在 0.3.0-alpha.1 销账（见下表）。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| ~~`web-host-seams/remove-browser-auth`~~（**0.3.0-alpha.1 起已销账，文件不在仓里**） | 原本让 `browser-auth.ts` 的 `isAuthenticated` 恒真（页面与资源都由本仓自研 web 层提供，这层 cookie 校验只剩阻碍）。**失效原因**：上游把认证面重写成 `authenticateBrowser` / `verifiedBrowser` / `authenticateApi`（带 ledger 准入线），`isAuthenticated` 已不存在；而 `@deepseek-ai/dsh-host-authentication-token` 本来就在本部署的 `exclude` 里（不做账号体系），装配面也没有它 | 本部署要挂这条认证面时按当时接口重做 | —（本仓自研替代，非债） |
| `web-host-seams/tools-registrations-read` | 宿主面（`core/tools`）：`ToolsService.registrations` 去掉 `private`（形状本来就是 `Pick<ToolRegistry, 'get' \| 'getAll'>`），本仓另立 `tool-registrations.contract.ts` 桥接；不恢复任何已删 API、不改行为 | 上游自己开公开读口（`registrations` 不再是 `private`）时删 | [`20261203-等上游公开注册项读口`](../.agents/debts/20261203-等上游公开注册项读口.md) |

## `module-exports/` —— 跨联邦 / 类型导出的形状

上游把类型按值再导出，跨联邦边界就变成运行期「没有这个导出」；这组补的是导出的形状，不是行为。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `module-exports/connection-client-rpc-reexport` | `client-connection` 的 `client/rpc.ts` 按值用 `RpcId`，而 `client/api.ts` / `client/index.ts` 又从这里再导出；类型被当值处理时链断（浏览器报 `does not provide an export named 'RpcId'`）→ 补一行再导出，两侧同形 | 上游把该再导出改成 `import type` 的正式面时删 | —（未立债：上游导出链缺陷） |

## `diagnostics/` —— 取证（必有销账条件）

这组只加观测、不改控制流；因为它不修任何东西，每条都必须带一个销账条件——定位到真因就删。

| 补丁 | 做什么 | 销账条件 | 关联债 |
| --- | --- | --- | --- |
| `diagnostics/agent-disposed-stack` | 上游 `agent/disposed` 的 `emitDisposed` 把监听器异常收成一句 message、栈因此丢失；本补丁只把栈附到原来那两行 warn 后面，**不改控制流** | 定位到具体监听器并修好后删 | 取证用，销账条件即定位到监听器；对应的上游问题见 [`20261119-上游 file-reference 的 prompt 清理假定 fiber.dispose 返回 Promise`](../.agents/debts/20261119-上游file-reference的prompt清理假定fiber.dispose返回Promise.md) |

## 分组规则

- **不改上游测试。** 本仓门禁不跑 `vendor/**` 的 tests（`just test` 排除）；补丁只改产品源码 / 样式，不顺手上游测试保持绿——上游测试该红是同步信号，改它会把信号抹掉。
- **一个目录 = 一件事。** 目录名是「这组解决什么」的主题短语，不是域、不是包、不是层。
- 新增补丁**先决定它属于哪件事**：同一件事的补丁放同一目录，哪怕它们改的是不同包、不同层（如 `session-window-read/` 的查询面与能力层两半）。
- **没有归属就新建目录**，目录名写成一句它解决什么，并在本 README 里为它加一节，同样写一句「这组解决什么」再列表。
- 判据可机械验证：每条补丁单独 `git apply --reverse --check` 通过；按 `vendor/steps.ts` 的顺序链式回放后与工作树逐字节一致——回放只在副本里做（`git worktree add /tmp/x`），**不许**在主工作树上 `git checkout -- .`。
