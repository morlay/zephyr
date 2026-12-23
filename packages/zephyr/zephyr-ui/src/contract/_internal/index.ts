// UI 令牌契约面里**手写**的那几份（生成器产不出：上游没有对应服务面，是本仓另立的能力）。
//
// 这里放的每一份都是「生成器产不出」的东西：上游没有对应服务/包，或上游那一面只覆盖了一部分成员。
// 每条 `export` 上方一句理由——写的是「为什么不能生成」，不是「它是什么」。

// 上游 `SlotRegistry` 的服务面上没有 `keys` / `declared` / `seen`（`specDynamic` 是内部方法、
// `keys` 在原型上不存在），所以它不是投影、生成器没有对应的上游成员可投影。
export * from "./slot-ledger.ts";
// 上游 adapter 表是私有的 `_scopes`，对外只有渲染器内部面 `scope()`；服务面上没有这两个成员。
export * from "./slot-scopes.ts";
// 右栏控制器的三个本层成员（`surfaceOf` / `measureRoom` / `reportAutoFullscreen`）：上游控制器面上
// 没有它们，生成物因此也不会有——它不是投影，是我们要的能力（红线④方向②）。
export * from "./sidebar-right-surfaces.ts";
// 自造内核句柄（要拿上游注册表实例本身去造控制器）：上游契约里没有「取实例」这一条。
export * from "./sidebar-right-tabs-handle.ts";
// 右栏控制器要的「钉住资源」缝：`resources` 是 client 能力（归 `@morlay/zephyr-app`），UI 机制不依赖它，
// 所以这一格只声明令牌，由装配侧的适配行（`ResourcePinDefault`）桥接。
export * from "./resource-pin.ts";
// 字典命名空间的机制（与插槽同一条模型：字典类做令牌，代理上游 `locale` 服务）。
export * from "./locale.ts";
// 外部形状的读口（`isRecord` / `propertyOf` / `recordOf` / `callableOf` 这些判据）：UI 机制与它的用例都要它。
// 与 `@morlay/zephyr-app/contract` 的 shape 读口同形（同名同实现）：机制搬过来后不能反向依赖 zephyr-app。
export * from "./shape.ts";
// 插槽机制（位置令牌 / 座位 / 作用域 / 注册面）：类型面与运行期都在 `./slots/`，机制不属于某一条上游服务面，
// 所以走手写契约这一面（`_internal`）而不是投影。
export * from "./slots/index.ts";
// 页面路由的类型面（路由表值 + `@PageRoute`）：上游没有「页面」这一层（它的主面板是内存选择），
// 是本仓另立的机制、不是投影。
export * from "./page-route.ts";
// 路由行的对外面（匹配结果 / query 键域 / 导航）与 `provideRouter` 的签名：地址面同样是本仓另立的能力，
// 上游 `ui-layout` 的服务面里没有它。
export * from "./router.ts";
// 路由行要「把地址里的会话设为当前会话」的缝：会话能力归上层（本层不认识域），所以这一格只声明令牌，
// 由装配侧的适配行桥接（与 `ResourcePinner` 同一条模型）。
export * from "./scope-openers.ts";
export * from "./shortcuts.ts";
// 上游 `dsh-client-ui-slots` 的**槽位词汇**（props 派生、运行时 props、翻译 NS、标准源绑定）：渲染器与
// slot 机制都在本包，这一面是那个上游面的本地承载者；消费方要这些类型就从本包契约面取。
export type {
  FactoryComponentPropsOf,
  InjectFace,
  PropsRenderFactories,
  PropsRuntime,
  RootStandardSourceContribution,
  SlotScopeAdapter,
  StandardSourceBinding,
  StoreDecl,
  Translate,
  TranslateNS,
} from "@deepseek-ai/dsh-client-ui-slots/client";
// 令牌别名：业务按这些名字注入（契约面的类名带 `Client` 后缀；别名是契约面的门面名）。
export { SlotsClient as Slots } from "../slots.contract.client.ts";
export { LocaleClient as Locale } from "../locale.contract.client.ts";
export { ConfigFormsClient as ConfigForms } from "../config-forms.contract.client.ts";
export { SettingsSchemaClient as SettingsSchema } from "../settings-schema.contract.client.ts";
export {
  SidebarRightClient as SidebarRight,
  type SidebarRightClient as SidebarRightFace,
} from "../sidebar-right.contract.client.ts";
export {
  SidebarRightTabsClient as SidebarRightTabs,
  type SidebarRightTabsClient as SidebarRightTabsFace,
} from "../sidebar-right-tabs.contract.client.ts";
