# 代码约定

源码里的约定：注释、副作用资源、日志与跨度、可测试性接缝。判据是 `just lint` 与 `just audit`，不是口头约定；
测试怎么写见[怎么测](./HOW_TO_TEST.md)。

## 注释与记录的分工

**事实归测试，理由归 `.agents/`，注释只留代码表达不了的那一点。**注释一旦复述实现或陈述事实，它就成了一份会漂的
第二真源，而它漂了不会红——下一个人会照着错的注释做决定。

- **允许写三类**：外部约束（「必须在本行 `onInit` 之前调」）、非显然副作用（「会写盘」）、与外部系统的契约
  （「上游按这个名字读」，但必须指得出用它的那一行）。
- **不许写**：复述实现、陈述事实（该有测试）、设计理由与取舍（归 `.agents/`）。
- **判据**：新注释里不出现「原来 / 曾经 / 已废弃 / 被 X 取代」；出现「不写时是 / 总是 / 一定 / 会」这类事实陈述时，
  先问「这条有对应的用例吗」——没有就先写用例，用例写不出来说明这条注释在猜。
- **导出的 API 用 JSDoc**：`/** … */` 首行是一句话结论，参数与返回值用 `@param` / `@returns`；签名自明的可省。
  风格照[适配行实现的样本](../../packages/zephyr/zephyr/src/compat/from-cordis.ts)。判据：`just lint`。
- **文件以单个换行结尾**：`pnpm exec oxfmt --check .` 判。

## 副作用资源与兜底

- **每个 `dispose` / `release` / `undo` 都要能指出调用点**：只有实现、没人调用 = 死代码，而资源仍然漏着。
  判据：**写 `dispose` 的同时写下调用它的那一行**；生命周期归容器（`bootstrapClient` / `onInit` 的 `ctx.effect` /
  `onDispose`），不归「谁想得起来谁调」。自查：`rg -n 'dispose|release' <本包 src>` 里每个定义都能指到一处调用。
- **兜底要「让缺失可见」，不是「让缺失不崩」**：判据是写兜底前问「缺了它，谁会知道」——答案是「没人」时，兜底就换成
  启动期硬判 + 一行可定位日志。
- **外部 I/O 可注入**：数据根、目录、时钟、网络作为构造参数或 `AppEnv` 契约给
  （[`AppEnv`](../../packages/zephyr/zephyr-app/src/contract/_internal/app-env.ts)：`dataDir` / `profileDir` / `dev` / `devFiles`）；
  运行期读 `process.env` 只许两类——显式开关（`DSH_TRACE`、`DSH_BUNDLE_*`）与「按配置给的变量名读密钥」（`apiKeyEnv`）。
- **不许增强上游的运行期契约**：不给 `Context` / `Events` 这类合并接口加成员。例外是上游自己约定的类型扩展点
  （CSS 模块声明、`@deepseek-ai/dsh-client-ui-slots` 的 `SlotMap` 这类声明面），每处要在同文件注释写清「谁贡献了哪个键」。
- **oxlint 的 `no-sync` 全开、无豁免**（[lint 配置](../../oxlint.config.ts) 的 `error`）：运行时、测试与脚本一律用异步
  node API；仅 `node:sqlite` / better-sqlite3 这类驱动语义例外。

## 日志与跨度

**日志记事件，span 记耗时与嵌套**：一次操作要在排查时看得见，靠它有一个 span，不靠多打一行日志。一个出口：结构化记录走
`@morlay/zephyr-log`（`logSink` → `LogExporter`），名字交给 `withName`，消息里不拼 `[xxx]` 前缀。

| 在哪                                         | 出口                                                                                                                 | 怎么写                                                      |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| cordis 树内（`packages/**` 的行、宿主、CLI） | `ctx.log`（结构化）/ `ctx.logger`（上游 printf 兼容面）/ `ctx.trace`                                                 | 失败 `error`、可恢复 `warn`、里程碑 `info`；耗时用 span     |
| 壳（Electron 主进程，没有 cordis 树）        | `shellDebugOf(env)` 的 `log` / `fail`（[壳的出口](../../packages/zephyr-desktop/zephyr-desktop-shell/src/debug.ts)） | 生命周期与失败；`fail` 不受 `ZEPHYR_DESKTOP_DEBUG` 开关吞掉 |
| 浏览器半 / preload（没有 OTel provider）     | `console.warn` / `console.error`                                                                                     | 只留给启动失败与连接异常，代码里写明理由                    |

- **业务代码不许 `console.log` / `console.debug` / `console.info`**：`just lint` 的 `no-console` 拦
  （`devpackages/**` 与 `.agents/skills/**` 是工具链输出，豁免）。
- **什么时候必须有 span**：跨进程 / 跨网络调用、一次事务或运维动作（`session.organize`）、一次 agent turn / 工具调用、
  批处理（每批一个，不用一个大 span 包住全程）。耗时用 `Tracer.startSpan(...).end()`，不在调用点自己算。
- **属性用 semconv**：`db.system.name` / `db.operation.name` / `db.query.text`、`http.request.method` / `url.path` /
  `http.response.status_code`、作用域 `log.logger`（`withName` 自动落）；`duration_ms` / `first_byte_ms` 是自定义键，
  用到的注释里写明。
- **远端边界一处埋**：unary 端点在 `RemoteHandlers.invoke` 开 span（名字就是 endpoint），流式在 `stream` 上开——不在每个
  endpoint 里各写一次。**失败必须 `setError`**（状态 + 异常事件）且异常原样抛，不吞、不包装。
- **装配没装日志与跨度时业务照跑**：`inject.optional` + 形状判据（`isLogger` / `isTracer`），缺了就直通。
- **判据**：`rg -n 'withSpan\(' packages` 里每个运维 / 批量入口都能指到一处；用假 `LogExporter` / 直通 span 就能跑。
  语汇与依赖口径见[zephyr-log 的设计](../../packages/zephyr/zephyr-log/.agents/designs/20261205-日志统一到OTel日志语义.md)。

## 可测试性接缝

- **注释里写「测试可以替换」，就必须留出口**——`private` 字段 + 注释是假出口。正例与反例都在 `RemoteDefault`：
  `transport` 是 `private`，但旁边留了 `useTransport(transport)`（有真实用例用它），那个「测试可替换」才是真的。
- **出口按「消费方」决定形态**：装配期一次性决定用注入；确有运行期替换需求才保留可变方法。先有消费方再开口。
- **加新接缝前先 `rg` 现有出口**（`useTransport|inject.optional`）：同一能力两套入口比没有入口更坏。
