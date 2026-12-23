# vendor/patches

上游 `vendor/deepseek-harness` 的本地补丁：**按上游目录结构 + 目标**布局——`{上游 group}/{上游 pkg}/{topic}.patch`（同一个包、不同目标各自一份，不合并）。这里只是目录：每个 topic **为什么需要它**写在下面；**做什么 / 什么条件销账 / 改到哪些文件**只在补丁文件头注释里，**步骤与排序理由**只在 [`vendor/steps/build-adaptation.ts`](../steps/build-adaptation.ts) 的注释里，不复述。

等上游的补丁把债链在「为什么」里（债在 [`vendor/.agents/debts/`](../.agents/debts/)）；构建适配、取证与内存 / 渲染成本的本地绕过不立债，写一句为什么。

## 按上游目录

- [`api/session-controller/`](./api/session-controller/) —— [`session-retention-batched`](./api/session-controller/session-retention-batched.patch)（渲染期写 store（publishRetention）→ 微任务批处理）、[`session-window-observation`](./api/session-controller/session-window-observation.patch)（会话读路径窗口化（查询面））、[`list-filter`](./api/session-controller/list-filter.patch)（`api/session/list` 只列顶层会话（`topLevel`）与归档口径（`archived`）下推到 `SessionQuery.listSessions` 的可选 filter）。
- [`client/connection/`](./client/connection/) —— [`connection-client-rpc-reexport`](./client/connection/connection-client-rpc-reexport.patch)（跨联邦的类型再导出形状）。
- [`client/store/`](./client/store/) —— [`input-path-cost`](./client/store/input-path-cost.patch)（输入路径上每键一次的固定开销（样式失效范围等））。
- [`client/ui-chat/`](./client/ui-chat/) —— [`input-path-cost`](./client/ui-chat/input-path-cost.patch)（输入路径上每键一次的固定开销（样式失效范围等））、[`conversation-recalc-scope`](./client/ui-chat/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）。
- [`client/ui-conversation/`](./client/ui-conversation/) —— [`sidebar-toggle-recalc`](./client/ui-conversation/sidebar-toggle-recalc.patch)（侧边栏开关每帧切继承型自定义属性 → 整页重算）、[`conversation-recalc-scope`](./client/ui-conversation/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）。
- [`client/ui-dockkit/`](./client/ui-dockkit/) —— [`conversation-recalc-scope`](./client/ui-dockkit/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）。
- [`client/ui-layout/`](./client/ui-layout/) —— [`sidebar-toggle-recalc`](./client/ui-layout/sidebar-toggle-recalc.patch)（侧边栏开关每帧切继承型自定义属性 → 整页重算）。
- [`client/ui-model-selection/`](./client/ui-model-selection/) —— [`model-selection-deferred-sync`](./client/ui-model-selection/model-selection-deferred-sync.patch)（渲染期写 store（模型选择 inject 工厂）→ 首次同步推到微任务）。
- [`client/ui-primitives/`](./client/ui-primitives/) —— [`menu-anchor-effect-deps`](./client/ui-primitives/menu-anchor-effect-deps.patch)（Menu 的 anchor effect 缺依赖数组 → 补这条 effect 真读的四个外部值）。
- [`client/ui-session-panel/`](./client/ui-session-panel/) —— [`conversation-recalc-scope`](./client/ui-session-panel/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）。
- [`client/ui-settings-general/`](./client/ui-settings-general/) —— [`input-path-cost`](./client/ui-settings-general/input-path-cost.patch)（输入路径上每键一次的固定开销（样式失效范围等））。
- [`client/ui-sidebar/`](./client/ui-sidebar/) —— [`conversation-recalc-scope`](./client/ui-sidebar/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）。
- [`client/ui-sidebar-browser/`](./client/ui-sidebar-browser/) —— [`conversation-recalc-scope`](./client/ui-sidebar-browser/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）。
- [`client/ui-subagent/`](./client/ui-subagent/) —— [`activity-name`](./client/ui-subagent/activity-name.patch)（活动列表显示子智能体名称 `name`，不显示创建标签 / 会话标题）。
- [`client/ui-trajectory/`](./client/ui-trajectory/) —— [`conversation-recalc-scope`](./client/ui-trajectory/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）。
- [`client/ui-user-questions/`](./client/ui-user-questions/) —— [`input-path-cost`](./client/ui-user-questions/input-path-cost.patch)（输入路径上每键一次的固定开销（样式失效范围等））。
- [`core/agent/`](./core/agent/) —— [`agent-disposed-stack`](./core/agent/agent-disposed-stack.patch)（取证：agent/disposed 监听器异常栈（不改控制流，定位到就删））。
- [`core/agent-loop/`](./core/agent-loop/) —— [`resume-window-read`](./core/agent-loop/resume-window-read.patch)（读窗口地基：openWrite 从持久化尾部发现权威地板（compactionFloor））。
- [`core/session/`](./core/session/) —— [`data-base-seq`](./core/session/data-base-seq.patch)（读窗口地基：数据面 baseSeq（session-resume-window，窗口从压缩地板起））。
- [`core/session-data/`](./core/session-data/) —— [`data-base-seq`](./core/session-data/data-base-seq.patch)（读窗口地基：数据面 baseSeq（session-resume-window，窗口从压缩地板起））。
- [`core/session-store/`](./core/session-store/) —— [`data-base-seq`](./core/session-store/data-base-seq.patch)（读窗口地基：数据面 baseSeq（session-resume-window，窗口从压缩地板起））、[`session-log-string-flatten`](./core/session-store/session-log-string-flatten.patch)（日志字符串钉住父 buffer → 追加时再 clone 一次）。
- [`core/tools/`](./core/tools/) —— [`tools-registrations-read`](./core/tools/tools-registrations-read.patch)（宿主注册项读口（等上游开公开读口））。
- [`experimental/client-ui-stats/`](./experimental/client-ui-stats/) —— [`conversation-recalc-scope`](./experimental/client-ui-stats/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）。
- [`experimental/timeline/`](./experimental/timeline/) —— [`conversation-recalc-scope`](./experimental/timeline/conversation-recalc-scope.patch)（根级 :has() 锚点改属性镜像 + 不再在 .body 上切继承变量）、[`task-id-title`](./experimental/timeline/task-id-title.patch)（任务树行与详情标题带 `{id}: {title}`）。
- [`host/open-in-app/`](./host/open-in-app/) —— [`api-prefix`](./host/open-in-app/api-prefix.patch)（`/open-in-app/*` 的三条宿主路由挪到 `/api/open-in-app/*`，落在 `/api` 的归属前缀里）。
- [`ptc-runtime/ptc-runtime-node/`](./ptc-runtime/ptc-runtime-node/) —— [`source-loader`](./ptc-runtime/ptc-runtime-node/source-loader.patch)（源码面转译器只由部署侧注入（DSH_SOURCE_LOADER）+ 桌面 ELECTRON_RUN_AS_NODE 接缝）。
- [`session-query/session-query/`](./session-query/session-query/) —— [`session-window-observation`](./session-query/session-query/session-window-observation.patch)（会话读路径窗口化（查询面））、[`list-filter`](./session-query/session-query/list-filter.patch)（`api/session/list` 只列顶层会话（`topLevel`）与归档口径（`archived`）下推到 `SessionQuery.listSessions` 的可选 filter）。
- [`session/session-data-persisted/`](./session/session-data-persisted/) —— [`resume-window-read`](./session/session-data-persisted/resume-window-read.patch)（读窗口地基：openWrite 从持久化尾部发现权威地板（compactionFloor））。
- [`subprocess/subprocess-local/`](./subprocess/subprocess-local/) —— [`subprocess-lazy-tsconfig-path`](./subprocess/subprocess-local/subprocess-lazy-tsconfig-path.patch)（SOURCE_TSCONFIG_PATH 惰性求值（happy-dom 里 import.meta.url 不是 file 协议））。
- [`typert/protocol/`](./typert/protocol/) —— [`decorator-dual-protocol`](./typert/protocol/decorator-dual-protocol.patch)（两套装饰器（typert Remote / cordis Inject）同时接受 TC39 与 legacy——本仓根 tsconfig 开 experimentalDecorators）。
- [`util/time/`](./util/time/) —— [`rrule-namespace-import`](./util/time/rrule-namespace-import.patch)（rrule 联邦产物没有 default，按 ESM 具名面导入）。
- [`vendor/cordis/`](./vendor/cordis/) —— [`decorator-dual-protocol`](./vendor/cordis/decorator-dual-protocol.patch)（两套装饰器（typert Remote / cordis Inject）同时接受 TC39 与 legacy——本仓根 tsconfig 开 experimentalDecorators）。

不在包目录里的步骤（[`vendor/steps/`](../steps/)）：[`base.ts`](../steps/base.ts)（同步基线：摘掉上游非产品面与不装配的包、删 devDependencies）、[`post.ts`](../steps/post.ts)（收尾：exports / 删 tsconfig / 页预算）、[`prebuild.ts`](../steps/prebuild.ts)（package-exports / typert / native）。

## 规则

- **布局**：`{上游 group}/{上游 pkg}/{topic}.patch`（上游根的 `packages/<group>/<pkg>/...`；上游根 `vendor/<x>/...` 的放 `vendor/<x>/`）。同一个包、不同目标各自一份，不合并；同一个主题改到多个包时每包各一份、topic 名相同、在 `build-adaptation.ts` 里相邻。
- **不改上游测试**：本仓门禁不跑 `vendor/**` 的 tests；补丁只改产品源码 / 样式，上游测试该红是同步信号。
- **新增补丁**：在 `vendor/steps/build-adaptation.ts` 里按顺序登记（带一句为什么 / 排位理由），在本 README 对应的包下加一条 topic 链接；文件头注释写清做什么 / 销账条件 / 改到哪些文件。
- **判据**：每条补丁单独 `git apply --reverse --check` 通过；按 `vendor/steps.ts` 的顺序链式回放后与工作树逐字节一致——回放只在副本里做（`git worktree add /tmp/x`），**不许**在主工作树上 `git checkout -- .`。
