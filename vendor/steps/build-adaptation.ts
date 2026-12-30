// 上游同步的补丁步骤（全部 `git` 步骤都在这儿聚合）：按链式回放的顺序逐张 apply，路径 = `{上游 group}/{上游 pkg}/{topic}.patch`
// （同一个包、不同目标各自一份；一眼看出改到上游哪些包）。每个 topic 的「做什么 / 为什么 / 销账条件」在对应 patch 文件头注释里。
//
// 顺序 = 链式回放的顺序（`base` 摘面 → 这里 → `post` 收尾）。排在前的固定理由（后面依赖前面的文件状态）：
//   · `data-base-seq` → `resume-window-read`：`session/session-data-persisted` 与 `core/agent-loop` 同文件叠加。
//   · `session-window-observation` 排在 `session-query/session-query` 与 `api/session-controller` 的其它补丁之前（同文件叠加）。
//   · `list-filter` 最后（`session-query/session-query` 的 `index.ts`/`corpus.ts` 与 `api/session-controller` 的 `list.ts`；filter 先、调用后）。
import type { Step } from "../../.agents/skills/zephyr-upstream-sync/scripts/upstream-sync/src/steps.ts";

export const steps: Step[] = [
  // decorator-dual-protocol：两套装饰器（typert Remote / cordis Inject）同时接受 TC39 与 legacy——本仓根 tsconfig 开 experimentalDecorators
  { type: "git", patch: "typert/protocol/decorator-dual-protocol.patch" },
  { type: "git", patch: "vendor/cordis/decorator-dual-protocol.patch" },
  // source-loader：源码面转译器只由部署侧注入（DSH_SOURCE_LOADER）+ 桌面 ELECTRON_RUN_AS_NODE 接缝
  { type: "git", patch: "ptc-runtime/ptc-runtime-node/source-loader.patch" },
  // wait-tool-exempt-deadline：`run_code` 的 deadline 在等待类工具（`wait_agent` / `ask_user_question`）挂起期间暂停
  // （同文件叠加，排在 source-loader 之后；等上游开豁免，债见 vendor/.agents/debts/20261229-等待类工具的嵌套等待计入ptc的deadline.md）
  { type: "git", patch: "ptc-runtime/ptc-runtime-node/wait-tool-exempt-deadline.patch" },
  // rrule-namespace-import：rrule 联邦产物没有 default，按 ESM 具名面导入
  { type: "git", patch: "util/time/rrule-namespace-import.patch" },
  // subprocess-lazy-tsconfig-path：SOURCE_TSCONFIG_PATH 惰性求值（happy-dom 里 import.meta.url 不是 file 协议）
  { type: "git", patch: "subprocess/subprocess-local/subprocess-lazy-tsconfig-path.patch" },
  // agent-disposed-stack：取证：agent/disposed 监听器异常栈（不改控制流，定位到就删）
  { type: "git", patch: "core/agent/agent-disposed-stack.patch" },
  // data-base-seq：读窗口地基：数据面 baseSeq（session-resume-window，窗口从压缩地板起）
  { type: "git", patch: "core/session/data-base-seq.patch" },
  { type: "git", patch: "core/session-data/data-base-seq.patch" },
  { type: "git", patch: "core/session-store/data-base-seq.patch" },
  // resume-window-read：读窗口地基：openWrite 从持久化尾部发现权威地板（compactionFloor）
  { type: "git", patch: "session/session-data-persisted/resume-window-read.patch" },
  { type: "git", patch: "core/agent-loop/resume-window-read.patch" },
  // model-selection-deferred-sync：渲染期写 store（模型选择 inject 工厂）→ 首次同步推到微任务
  { type: "git", patch: "client/ui-model-selection/model-selection-deferred-sync.patch" },
  // session-retention-batched：渲染期写 store（publishRetention）→ 微任务批处理
  { type: "git", patch: "api/session-controller/session-retention-batched.patch" },
  // menu-anchor-effect-deps：Menu 的 anchor effect 缺依赖数组 → 补这条 effect 真读的四个外部值
  { type: "git", patch: "client/ui-primitives/menu-anchor-effect-deps.patch" },
  // session-log-string-flatten：日志字符串钉住父 buffer → 追加时再 clone 一次
  { type: "git", patch: "core/session-store/session-log-string-flatten.patch" },
  // connection-client-rpc-reexport：跨联邦的类型再导出形状
  { type: "git", patch: "client/connection/connection-client-rpc-reexport.patch" },
  // tools-registrations-read：宿主注册项读口（等上游开公开读口）
  { type: "git", patch: "core/tools/tools-registrations-read.patch" },
  // input-path-cost：输入路径上每键一次的固定开销（样式失效范围等）
  { type: "git", patch: "client/store/input-path-cost.patch" },
  { type: "git", patch: "client/ui-chat/input-path-cost.patch" },
  // 0.4.0-rc.1 销账：client/ui-settings-general/input-path-cost（上游 2ee66f7c 起改用 `~` 兄弟 + `::before` 画分隔线，
  // GeneralSection.module.css 里已没有兄弟组合符的 `:has()`）。
  { type: "git", patch: "client/ui-user-questions/input-path-cost.patch" },
  // sidebar-toggle-recalc：侧边栏开关每帧切继承型自定义属性 → 整页重算
  { type: "git", patch: "client/ui-conversation/sidebar-toggle-recalc.patch" },
  { type: "git", patch: "client/ui-layout/sidebar-toggle-recalc.patch" },
  // conversation-recalc-scope：根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量
  // （0.4.0-alpha.1 销账两张：ui-dockkit 与 ui-sidebar-browser——上游改用 gestureShield 覆盖，根级 :has 选择器已删）
  // （0.4.0-rc.1 销账三张：ui-conversation / ui-trajectory / experimental-client-ui-stats——上游 8b5582ac 删掉
  // composer-overlay 与 scroll 锚点的 :has() 规则、改由 ChatViewport.scroller 直接写标记，并在各子树根 reset 继承变量；
  // 剩下 ui-chat 的 .asideSlot 镜像 + 屏外条目 contain、ui-session-panel 的 moving 镜像到 aside 层、ui-sidebar 与 timeline 的样式）
  { type: "git", patch: "client/ui-chat/conversation-recalc-scope.patch" },
  { type: "git", patch: "client/ui-session-panel/conversation-recalc-scope.patch" },
  // 0.4.1-alpha.1 销账：client/ui-sidebar/conversation-recalc-scope——上游把根级 `:has([data-sidebar-collapsed='true'])`
  // 规则删掉，菜单起点变量改由 `html[data-windows-sidebar-collapsed] [data-windows-menu]` 直接作用到菜单宿主。
  { type: "git", patch: "experimental/timeline/conversation-recalc-scope.patch" },
  // session-window-observation：会话读路径窗口化（查询面）
  { type: "git", patch: "api/session-controller/session-window-observation.patch" },
  { type: "git", patch: "session-query/session-query/session-window-observation.patch" },
  // list-filter：`api/session/list` 只列顶层会话、归档口径交给 `SessionQuery.listSessions` 的可选 filter
  // （先给 `session-query` 的 `listSessions` 加 filter，再让 `list()` 传它；缺省全量、向后兼容）。
  { type: "git", patch: "session-query/session-query/list-filter.patch" },
  { type: "git", patch: "api/session-controller/list-filter.patch" },
  // activity-name：子智能体活动列表显示名称（`name`），不显示创建标签 / 会话标题
  { type: "git", patch: "client/ui-subagent/activity-name.patch" },
  // task-id-title：timeline 任务树行与任务详情标题带 `{id}: {title}`
  { type: "git", patch: "experimental/timeline/task-id-title.patch" },
  // api-prefix：`/open-in-app/*` 的三条宿主路由挪到 `/api/open-in-app/*`（宿主与浏览器共用 `shared.ts` 的常量，一起跟）
  // 无同文件叠加，排在末尾。
  { type: "git", patch: "host/open-in-app/api-prefix.patch" },
];
