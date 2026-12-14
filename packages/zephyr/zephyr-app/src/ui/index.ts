// 前端面的**装配入口**：只导出装配模块与跨包要用的契约。
//
// 服务的实现（`slots.service`/`ui-renderer.service`/`resources.service`…）**不从这里出**：
// 它们深引上游源码（`.../src/client/*.tsx`），只在装配内部用；入口导出它们会让消费方把整条
// 实现链（含深引）拖进自己的模块图——在非 vite 环境（如 vitest）里会直接解析失败。
export * from "./provide.ts";
export * from "./bootstrap-client.ts";
export { attachHotDispose, type HotContext } from "./hot-dispose.ts";
// 契约覆盖判据（`AssertCoveredStrict` / `AssertTrue`）：**只有类型**，浏览器半的契约也用它守
// 「上游有而契约没列的成员」与「同名成员的签名对不上」。从包根进 = 拖宿主图（`home-paths` / 装配链），
// 所以浏览器半从这里取。
// 只留真有业务消费者的那一个（`AssertTrue`：`dsh-agent` 的 system-prompt-sections、`dsh-session` 的
// session-identity 用它对上游常量）。契约是生成物，方法集与形状由生成器保证；`AssertWireFace` /
// `AssertCoveredStrict` 那几件是「手写契约」时代的守卫，需要时再从 `@morlay/zephyr-app/contract` 取。
export type { AssertTrue } from "@morlay/zephyr-app/contract";
export * from "@morlay/zephyr-app/contract";
export { provideClientConnection } from "./connection.provide.ts";
export { ClientConnectionDefault } from "./connection.service.ts";
export * from "@morlay/zephyr-app/contract";
// unary 的结果封装（纯类型）：界面拿远程方法的返回形状时用它，不必经宿主面 `@morlay/zephyr-app/remote`。
export type { RemoteFailureWire, RemoteResultWire } from "@morlay/zephyr-app/contract";
export * from "./remote-transport.ts";
// 上游 `remote.<ns>` 那一面的**读口**（`remoteNamespaceOf` / `remoteMethodOf` / `remoteNamespaceKey`）。
// 业务包的客户端形态与装配观测都用它：类型面没有这些成员，读法收在这里，调用方不必各写一次断言。
export * from "./dynamic-face.ts";
// 流面的**词汇**（`RemoteStream` / `RemoteStreamOptions` / `carrierFailure`）：承载者是本包的 `./contract`
// 与 `remote.service.ts`（上游 gateway 的 client 面）。上层（各域 ui 行）取它就走这里——
// 「上游包唯一化」口径下，本层是这个面的 owner，上层再直连即红。
export {
  RemoteStream,
  carrierFailure,
  type RemoteStreamOptions,
} from "@deepseek-ai/dsh-api-gateway/client";
// 传输契约（`RemoteTransport` + 它的 wire 形状）在契约面，上面那条 `export * from "@morlay/zephyr-app/contract"`
// 已经转出；这里只出生产实现行与装配函数：转发层注入 `RemoteTransport`，装配面用 `provideRemoteTransport()`。
export * from "./mux-transport.service.ts";
export * from "./remote.provide.ts";
// remote 组的装载入口：**两端共用同一行**（宿主半注册执行面、浏览器半 `$mount` API 面，
// 缺哪一半只做另一半，见 `RemoteGroupsDefault`）。从这一面出是因为浏览器半不能引包根
// （包根带 `home-paths` 那类 node 依赖），而装配清单要在两端各装一次同一条。
export { RemoteGroupsClient } from "./remote-groups.client.ts";
export { provideClientRemoteGroups } from "./remote-groups.client.ts";
// 装配面要在清单里按实现类定位/剔除这两行（`configure` / `without`），所以实现类也要出。
export { RemoteDefault } from "./remote.service.ts";
// 投影的**通用容器**（键 → 值 + seq 语义）：框架只给这个，不解释任何命名空间。
// 「哪条流喂它」属于各域（本仓的 `session/control` 中继在 `@morlay/dsh-conversation/ui`）。
export { ProjectionValueStore, type ProjectionFace } from "./projection-store.ts";
// `@Remote`（方法装饰器）**不在这里导出**：`Remote` 这个名字是上游装载面契约。
// 需要它的业务包从子路径拿：`@morlay/zephyr-app/ui`。
// 两端共用的词汇在契约面（装饰器本体 `src/contract/_internal/remote-decorators.ts`）：面入口纪律不许 `src/client/**`
// 自引 `@morlay/zephyr-app/remote*`（那是宿主桶），走 `/contract` 是「走出口」的那条路。
export { RemoteGroup, remoteGroupNameOf } from "@morlay/zephyr-app/contract";
export {
  Slot,
  SlotContribution,
  applySlotDeclaration,
  slotDeclarationOf,
} from "./slot.decorator.ts";
export { SlotProvider, SlotView, SlotViewBase, slotViewOf } from "./slot-view.tsx";
// 「位置名只有运行期才知道」的注册口：`register` 是按 key 推断 props 的类型面（key 必须写死），装配器与
// 装饰器那条路走的是上游的**擦除面**。适配与形状校验在 `slot-registration.ts` 里做一次，装配方不必各自
// 用 `as never` 抹平——dsh 的 bundle 声明上游位置（key 来自别的包）就是这一类调用方。
export {
  registerAtRuntime,
  registerFactoryAtRuntime,
  type RuntimeSlotEntry,
  type SlotEntryChildSpec,
} from "./slot-registration.ts";
export { View, ViewScope, positionNameOf, viewRegistrationOf } from "./view.tsx";
// 槽位注册表的投影契约是生成物（`SlotsClient`，`@deepseek-ai/dsh-client-ui-renderer` 的 `slots` 面）：
// 上面那条 `export * from "@morlay/zephyr-app/contract"` 已转出它，这里只补旧名的别名。
// 「位置名只有运行期才知道」那条路用的加宽视图是 `./slot-registration.ts` 的 `SlotsRuntimeFace`（类型视图，不是契约）。
export { SlotsClient as Slots } from "@morlay/zephyr-app/contract";
export type { SlotsRuntimeFace } from "./slot-registration.ts";
// `SlotLedger` / `SlotScopes`（适配面的契约）也在契约面，上面那条 `export *` 已覆盖；这里只出装配行。
// 兜底**通用** root 标准源（名字来自上游 `AppFrame` 的硬编码）：最小装配装上它，AppFrame 就能渲染。
// 业务兜底（`session` scope 与 root 源的真实实现）归业务域，框架不再导出。
export { RootStandardFallback, absentRootStandard } from "./root-standard-fallback.ts";
export * from "./renderer.provide.ts";
// 契约**本体**显式列名导出：`*Covered` / `*NoExtra` 那类守卫是**判据**、不是 API，
// 留在契约文件内部（仓内要引用时直接引文件）。公开出口多一个类型，就是多一处要向后兼容的东西。
export { LocaleClient as Locale } from "@morlay/zephyr-app/contract";
export { FileDragDefault } from "./file-drag.service.ts";
// **浏览器半契约的公开名 = 生成物的别名**（本轮基线的形态）：面本身由
// `@local/contract-generator` 按上游 `contextServices` 投影到 `src/contract/*.contract.client.ts`，
// 手写那几份已删。别名留在这里的原因只有一个：消费方（含 `apps/**`）不必为一个内部改名付代价。
export { ConfigFormsClient as ConfigForms } from "@morlay/zephyr-app/contract";
export { provideTheme } from "./theme.provide.ts";
// 与 theme / layout / sidebar-right 同一档：非全链装配也要能装真 `Locale`
// （不然只能整条 `provideClientChain()`——那条还要 DOM——或者伪造 `Locale`，见
// `.agents/standards/HOW_TO_VERIFY.md` 的「禁止实现整个契约的替身」）。
export { provideLocale } from "./locale.provide.ts";
export { provideLayout } from "./layout.provide.ts";
export { provideSidebarRight } from "./sidebar-right.provide.ts";
// 装配面要 `configure(SidebarRightDefault, { onScreenScope })`：实现类与配置类型都要出。
export {
  SidebarRightDefault,
  SidebarRightSurfacesDefault,
  type SidebarRightConfig,
} from "./controller.service.ts";
export { ConfigFormsInMemory } from "./config-forms.fake.ts";
// 响应式行：`useMediaQuery` / `useMobile` 的 owner（上游六个 client 行的 inject 前置）。
export { UiResponsiveDefault } from "./ui-responsive.service.ts";
export { provideUiResponsive } from "./ui-responsive.provide.ts";
// 右侧栏是应用框架的位：导航面与 tab 类型注册表都由框架 app 出令牌，各域的 UI 行只认它们。
// 投影那一半（`SidebarRightClient`）是生成物；本层扩展面 `SidebarRightSurfaces` 是另立的独立契约
// （契约面的 `_internal/sidebar-right-surfaces.ts`，红线④方向②），由 `SidebarRightSurfacesDefault` 桥接。
export {
  SidebarRightClient as SidebarRight,
  type SidebarRightClient as SidebarRightFace,
  SidebarRightSurfaces,
} from "@morlay/zephyr-app/contract";
export {
  SidebarRightTabsClient as SidebarRightTabs,
  type SidebarRightTabsClient as SidebarRightTabsFace,
} from "@morlay/zephyr-app/contract";
// 内核句柄（`SidebarRightTabsHandle`）：`face` 从上游投影契约移出后独立成它（红线④的方向②），
// 取实例的消费方只认这一个——它在契约面，上面那条 `export *` 已转出。
// 装配面要按实现类定位这一行（configure / without），所以实现类也出。
export { SidebarRightTabsDefault, SidebarRightTabsHandleDefault } from "./tabs.service.ts";
export { SettingsSchemaClient as SettingsSchema } from "@morlay/zephyr-app/contract";
export { SettingsSchemaDefault } from "./settings-schema.service.ts";
// `localStorage` / `sessionStorage` 的代理（同步内存真源 + IndexedDB 异步落盘）。
export {
  idbStorageBackend,
  installMemoryStorage,
  installStorageShim,
  type StorageBackend,
  type StorageShim,
  type StorageShimResult,
  type StorageStore,
} from "./storage-shim.service.ts";
// 浏览器侧的「同步配置」桩：没有 Host 同步通道的装配给上游 client 行用它（见 `synced-config.ts`）。
export { fixedSyncedConfig, fixedSyncedRef } from "./synced-config.ts";
