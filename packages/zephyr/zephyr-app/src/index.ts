// **host 入口**（`@morlay/zephyr-app`）：宿主装配所需的契约与装配函数，仅此而已。
export * from "./home-paths.ts";
// TOML 的**通用**读写面（三处消费方共用一份编码规则：null 哨兵、多行、坏文本口径）。
// 与 `home-paths` 同一形状：只做「文本 ↔ 对象」，不给路径、不读环境。
export * from "./toml.ts";

//
// 三条边界：
// 1. **服务实现（`*Default`）不从这里出** —— 它们是装配内部的东西，测试走 `./testing`；
// 2. **开发态的一切不从这里出** —— `Federation` / `ClientModules` / `ViteHandoff` / 页面兜底
//    都是开发运行时的事，住开发运行时那个包；这里只有**三条空契约**（`ClientAssets` / `DevHmr` / `IdleGuard`）；
// 3. **浏览器半不从这里出** —— 见 `./client`（宿主进程加载包入口时不能带进 CSS/React）。
//
// 装配单位是 **provider 清单**：每个域导出一个 `provideXxx(...features)`，装配面只写
// `providers: [...provideXxx()]`（没有 `imports`、没有 Module 容器）。
export { AppEnvBase } from "./app-env.base.ts";
export { AppEnvDefault } from "./app-env.service.ts";
export { provideAppEnv } from "./app-env.provide.ts";
// 装配层自己的契约（DI 核心不认识它们）：部署参数、wire 路由表、凭证、契约覆盖判据。
// 契约一律走契约面出口（`@morlay/zephyr-app/contract`）：包根只**转出**共享面的名字，不碰它的实现。
export { AppEnv, type AppEnvValues } from "@morlay/zephyr-app/contract";
export {
  RemoteHandlers,
  type RemoteEventListener,
  type RemoteHandler,
  type RemoteStreamHandler,
} from "@morlay/zephyr-app/contract";
// 凭证面是生成物（`src/contract/credentials.contract.ts`）的转出，不再是包根自己的一份手写契约。
export { Credentials } from "@morlay/zephyr-app/contract";
// 只留真有业务消费者的那一个（`AssertTrue`：`dsh-agent` 的 system-prompt-sections、`dsh-session` 的
// session-identity 用它对上游常量）。契约是生成物，方法集与形状由生成器保证；`AssertWireFace` /
// `AssertCoveredStrict` 那几件是「手写契约」时代的守卫，需要时再从 `@morlay/zephyr-app/contract` 取。
export type { AssertTrue } from "@morlay/zephyr-app/contract";
// 三条**空契约**：前端资产怎么出、开发态何时换树、换树前谁还算忙。**只声明、不含实现**——
// dev 的实现住在开发运行时那个包；prod 的实现是静态目录投递（`StaticClientAssets`，不引构建链）。
export {
  CLIENT_MODULES_PREFIX,
  ClientAssets,
  type ClientAssetsRequest,
  type ClientAssetsResponse,
} from "@morlay/zephyr-app/contract";
export { DevHmr, type DevHmrHooks } from "@morlay/zephyr-app/contract";
export { IdleGuard } from "@morlay/zephyr-app/contract";
export { provideApiGateway } from "./api-gateway.provide.ts";
export { RemoteQuestions, type ScopedAgentRef } from "@morlay/zephyr-app/contract";
// 转发事件的来源行：可被装配侧 `without(RemoteEventsSource)` 剔掉——没有浏览器客户端的装配（headless）不挂它，
// 那时 `user-questions/request` / `approval/request` 走上游 `noAnswerer`（立刻以「没有应答者」拒绝，不挂起）。
export { RemoteEventsSource } from "./remote-events.service.ts";
export { provideMuxServer } from "./api-gateway.provide.ts";

export { RemoteHandlersDefault } from "./remote-handlers.service.ts";
export { MuxServer } from "./mux-server.service.ts";
export { provideConnection } from "./connection.provide.ts";
export { provideLoggerExporter } from "./logger-exporter.provide.ts";
export { provideRemoteAccess } from "./remote-access.provide.ts";

export { provideTypert } from "./typert.provide.ts";
export { configureWebStartup, provideWeb } from "./web.provide.ts";
// **生产态**的装配行（`bootstrap.mjs` 调它）：静态目录投递。不引开发运行时那个包。
export { productionProviders, type ProductionOptions } from "./production.provide.ts";
export { StaticClientAssets } from "./static-client-assets.service.ts";
export { ServeStatic } from "./serve-static.service.ts";
// 宿主连接面是生成物（`src/contract/connection.contract.ts`）的转出，不再是包根自己的一份手写契约。
export { Connection } from "@morlay/zephyr-app/contract";
export {
  ClientConnection,
  type ClientConnectionCovered,
  type ClientConnectionNoExtra,
  type ConnectionGeneration,
} from "@morlay/zephyr-app/contract";
// 上游装载面契约（`remote.<ns>` 那一面）。
// remote 组的**唯一消费入口**：一个 `@RemoteGroup` 声明就够（执行面 + API 面各按自己那一半）。
export { RemoteGroupsHost } from "./remote-groups.host.ts";
export { provideRemoteGroups } from "./remote-groups.provide.ts";
// api-group 的装配行（`/api` 前缀内的 REST 分派 + 每组 openapi.json）；声明层与纯函数走 `@morlay/zephyr-app/api`。
export { provideApiGroups } from "./api/provide.ts";
// 宿主面的**一条入口**：8 条框架行的顺序是框架层的事实，不该由装配面抄一遍（细粒度入口仍在，给测试用）。
export { provideFrameworkHost } from "./framework.provide.ts";
// unary 的 wire 结果形状从契约面取（`@morlay/zephyr-app/contract`）：它两端共用，不是宿主装配的面。

export { Typert } from "@morlay/zephyr-app/contract";
// **显式命名导出，不用 `export *`**：这份面还带着「待生成」的账（见契约文件的 `契约归属`），
// 具名导出让「往它加一个导出」必须改这一行；面迁到生成物之后这一行随文件一起消失。
export {
  WebServer,
  type HttpHost,
  type RegisteredRoute,
  type WebRoute,
  type WebUpgradeRoute,
} from "@morlay/zephyr-app/contract";
export {
  WebStartup,
  type WebStartupConfig,
  type WebStartupValues,
} from "@morlay/zephyr-app/contract";
// 配置面的**投影契约**是生成物（`src/contract/settings.contract.ts`）：上游 `SettingsForms` 的 8 个成员，
// 服务名就是上游那个 `settings`。设置项的**注册机制**（schema 注册表 + `@Setting` 装饰器）在各域用；
// setting 包只留数据面（`settings.toml` 的读写）。
export { Settings } from "@morlay/zephyr-app/contract";
// 凭证键的三个值（`credentialKey` / `credentialKeyId` / `parseCredentialKey`）**不在这里转出**：
// 凭证域的承载者是 `@morlay/dsh-auth`（它实现 `Credentials` 契约、转发上游 `LocalCredentialProvider`），
// 「上游包唯一化」口径下这个上游面归它，本层再出就是第二个 owner。要用的走 `@morlay/dsh-auth`。
// 整份文档的读口 `snapshot` 是本仓自造的独立契约（红线④：上游 `SettingsForms` 没有这个成员）。
export {
  SettingDocumentSource,
  type SettingDocument,
  type SettingNamespaceView,
} from "@morlay/zephyr-app/contract";
// 两个**具体设置项**：`ui-theme` 的 schema 与「开发者工具」偏好（`ui-settings` 命名空间）。
export * from "./ui-theme-schema.service.ts";
export * from "./ui-settings-preferences.service.ts";
export * from "./setting-schema.service.ts";
// `Setting` 装饰器与 `settingRow` 模板属**设置机制的使用方**，已搬到 `@morlay/dsh-setting`；
// 这里只留注册表（`SettingSchema`，本包自己的 ui 也在用）。
// 造配置 schema 的口子：上游 `schemastery` 是设置面的值；上层造 schema 经本层出口——
// 「上游包唯一化」口径里本层是这个面的承载者（`zephyr-ui` 已占面，上层再直连即红）。
export { default as z } from "@deepseek-ai/schemastery";
