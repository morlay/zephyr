// 两半共用的契约面：**一个出口**，host 与 client 都从这里取。
//
// 为什么单开一个出口：`src/client/**` 这类子入口面里的共享契约必须走包出口，而这几个契约又被 host
// 半（`src/api-gateway/**`、`src/index.ts`）用着——从包根取会把整个 host 桶拖进浏览器产物。
// 本出口只放**契约与纯类型工具**：不含实现、不含宿主依赖，浏览器半引用它是安全的。
//
// **这里放的每一份都是「生成器产不出」的东西**：上游没有对应服务/包，或上游那一面只覆盖了一部分成员。
// 每条 `export` 上方一句理由——写的是「为什么不能生成」，不是「它是什么」。能生成的一律住面上
//（`src/contract/*.contract.ts`，带 `@generated` 头注），不要往这里加。

// 上游有那一面，但**生成物只覆盖一部分成员**：缺口是我们补的，生成器按上游面投影会把它们丢掉。

// 上游**没有**对应物（没有那个包、或那个包不归本包）：生成器的输入是上游包，没有输入就没有产物。

// 遍历已装配的 `@RemoteGroup` 宿主实例（读 `ctx[根].reflect.store` 的纯函数）：宿主半与客户端半都要用它，
// 两半分居包根与 `ui/`，所以它住契约面。
export * from "./remote-group-hosts.ts";
// 装配层的 Remote 路由表：上游没有这个服务（`gateway.invoke` 按全局服务名找实现，落不到我们
// 「每行一个作用域」的装配），所以它不是任何上游面的投影。
export * from "./remote-handlers.ts";
// 宿主转发请求面（要答复的事件派发）：对应上游那半归 `dsh-api-remote-access` 的承载者，不归本包，
// 生成器按 `owner` 分派，不会给它生成。
export * from "./remote-questions.ts";
// 部署参数（数据根 / 装配根 / 起始目录）：上游没有 `app-env` 这个包——它是本仓的装配输入。
export * from "./app-env.ts";
// 前端资产的形态缝（dev 由开发运行时出、prod 由静态目录出）：上游没有该包，`dsh-host-webserver`
// 只到静态投递，没有「怎么出页面」这一层。
export * from "./client-assets.ts";
// 自造传输：mux / unary 两条 wire 的抽象，上游 `remote` 面只有 API 面、没有传输这一层。
export * from "./remote-transport.ts";
// 自研载体的 wire 分派缝：上游公开面只到 `invoke` / `stream`，结算 `$events/result` 的 `dispatchRpc`
// 是私有方法，没有可投影的上游成员。
export * from "./wire-dispatch.ts";
// unary 的 wire 结果形状（`{ ok, value }` / `{ ok, error }`）与折错：**两端共用**（宿主包、浏览器解包、
// 各域的端点面客户端都按它读）。上游 wire 由本仓 `MuxServer` 独占，没有上游包或服务可投影。
export * from "./remote-result.ts";
// 「wire 上的 id → 本端作用域」是本仓加的：上游 `ui-approval` 直接拿作用域对象，没有解析层。
export * from "./scope-resolver.ts";
// 自造内核句柄（要拿上游注册表实例本身去造控制器）：上游契约里没有「取实例」这一条。
export * from "./sidebar-right-tabs-handle.ts";
// 浏览器侧的连接面：上游浏览器半的 `apply` 把传输/认证/全局钩子缠在一起、注册名又与宿主同名，
// 本仓自研实现，面也就不是上游那个面的投影。
export * from "./client-connection.ts";
// 开发态换树缝（何时可以换）：上游没有该服务——换树是开发运行时的事，生产态不装。
export * from "./dev-hmr.ts";
// 多值忙判据（`@Injectable({ multi: true })`）：生成器投影的是「一个服务一个实现」的上游面，
// 产不出「一个令牌多条登记」的缝。
export * from "./idle-guard.ts";
// 上游 `dsh-host-webserver` 在生成清单里是 `usage: superseded`（已被上游别的包取代），不生成。
export * from "./web-server.ts";
// 部署启动值（host / port / trustedHosts）：上游没有该包，值由装配面给。
export * from "./web-startup.ts";

// 上游**没有那两个成员**（框架层红线④：多出来的能力另立契约，由适配层桥接）。

// 右栏控制器的三个本层成员（`surfaceOf` / `measureRoom` / `reportAutoFullscreen`）：上游控制器面上
// 没有它们，生成物因此也不会有——它不是投影，是我们要的能力（红线④方向②）。
export * from "./sidebar-right-surfaces.ts";
// 上游 `SlotRegistry` 的服务面上没有 `keys` / `declared` / `seen`（`specDynamic` 是内部方法、
// `keys` 在原型上不存在），所以它不是投影、生成器没有对应的上游成员可投影。
export * from "./slot-ledger.ts";
// 上游 adapter 表是私有的 `_scopes`，对外只有渲染器内部面 `scope()`；服务面上没有这两个成员。
export * from "./slot-scopes.ts";
// 整份配置文档的读口（`snapshot`）：上游 `SettingsForms` 只有 `describe`，而那一份**已脱敏**——落盘、回写与
// `@Setting` 的启动读口要的是明文，所以它不是投影。`dsh-setting` 的适配行桥接给同一份内存文档。
export * from "./settings-document.ts";

// 判据原语：生成器产契约、不产守卫（`AssertCoveredStrict` 这类是「契约 vs 上游」的类型比较，
// 与任何上游包无关，生成器没有输入）。
export * from "./coverage.ts";

// 上游 `ClientRemoteAccess` 的形参类型：生成物按需 import 它、不转出，而消费方（实现类与装扩展的行）
// 要按名字写「效果工厂」的类型。上游那个名字只有类型身份，转出一条同名别名即可。
export type { AccessEffect } from "@deepseek-ai/dsh-api-remote-access/client";

// 外部形状的读口（`isRecord` / `propertyOf` / `recordOf` / `callableOf` 这些判据）：三个面都要它。
// 契约面（`remote-decorators.ts` 读反射）、宿主面（`api-gateway` / `web` / `connection`）、测试面。
// 放这里而不是 `client/shape.ts`：`client` 是**浏览器专属**的子出口，宿主面引它等于把渲染链拖进宿主
// 进程（面矩阵里 `server → client` 也是红的）。`client/shape.ts` 已删——浏览器面直接用本出口。
export * from "./shape.ts";
// 两端共用的运行时注册表契约（宿主：descriptor 登记与分派；浏览器：`contexts` 把 `agentId` 换回作用域）。
// 上游 `dsh-client-ui-slots` 的**槽位词汇**（props 派生、运行时 props、翻译 NS、标准源绑定）：渲染器与
// slot 机制都在本包，所以这一面是那个上游面的本地承载者；`zephyr-ui` 与各域要这些类型就从这里取。
export type {
  FactoryComponentPropsOf,
  InjectFace,
  PropsRenderFactories,
  PropsRuntime,
  RootStandardSourceContribution,
  SlotScopeAdapter,
  StandardSourceBinding,
  Translate,
  TranslateNS,
} from "@deepseek-ai/dsh-client-ui-slots/client";
// `@RemoteGroup` / `@Remote`：**两端共用**的词汇（宿主注册、浏览器与端点面声明）。它是装饰器实现而不是纯
// 类型，所以本体就在契约面（`./remote-decorators.ts`）——浏览器半（`./client/remote`）与各包端点面都从
// 这个出口取；宿主面 `./remote/*` 现在也直接从这里 import（`src/remote/decorators.ts` 那层转发已删）。
//
// **显式列名，不用 `export *`**：装饰器的 `Remote` 与本出口的契约类 `Remote`（`remote.ts`）同名，
// 两条 `export *` 撞名时 TS 会把该名字从出口里静默丢掉。方法装饰器沿用宿主面的那个别名 `RemoteMethod`
// （`Remote` 这个名字在两端都属于上游装载面契约）。
export {
  Remote as RemoteMethod,
  // 浏览器侧的转发装饰器：与生成契约类 `RemoteClient`（上游 `ClientRemote` 的投影）同名，出口上撞名时
  // TS 会把该名字静默丢掉，所以**别名出这条**（装饰器函数名不变）。
  RemoteClient as RemoteClientDecorator,
  RemoteGroup,
  groupNameOf,
  isRemoteGroupHost,
  kRemoteGroupHost,
  remoteClientOf,
  remoteDescriptorsOf,
  remoteGroupBindingOf,
  remoteGroupNameOf,
  remoteGroupOptionsOf,
  remoteMethodParametersOf,
  remoteMethodsOf,
  remoteStreamMethodsOf,
} from "./remote-decorators.ts";
export type {
  PassThroughCodec,
  RemoteClientFacade,
  RemoteDescriptor,
  RemoteGroupContribution,
  RemoteGroupOptions,
  RemoteMethodOptions,
} from "./remote-decorators.ts";
