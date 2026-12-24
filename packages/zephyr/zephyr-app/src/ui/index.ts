// 前端面的**装配入口**：只导出 client 能力（连接 / 远端 / typert / 资源 / 凭证 / 设置宿主面 /
// 存储代理 / 投影容器）的装配模块与跨包要用的契约。
//
// UI 机制与呈现（slots / renderer / 装饰器与视图 / 布局 / 主题 / 字典 / 快捷键 / 右键菜单 /
// 文件拖拽 / 响应式 / 右栏动作面）归 `@morlay/zephyr-ui`；本出口只留 client 能力（出口名不变）。
//
// 服务的实现**不从这里出**：它们深引上游源码（`.../src/client/*.tsx`），只在装配内部用；入口导出它们会让
// 消费方把整条实现链（含深引）拖进自己的模块图——在非 vite 环境（如 vitest）里会直接解析失败。
export * from "./provide.ts";
export * from "./bootstrap-client.ts";
export { attachHotDispose, type HotContext } from "./hot-dispose.ts";
// 契约覆盖判据（`AssertTrue` 这类）与契约面本身：浏览器半从这里取。
export * from "@morlay/zephyr-app/contract";
export { provideClientConnection } from "./connection.provide.ts";
export { ClientConnectionDefault } from "./connection.service.ts";
// unary 的结果封装（纯类型）：界面拿远程方法的返回形状时用它，不必经宿主面 `@morlay/zephyr-app/remote`。
export type { RemoteFailureWire, RemoteResultWire } from "@morlay/zephyr-app/contract";
export * from "./remote-transport.ts";
// 上游 `remote.<ns>` 那一面的**读口**（`remoteNamespaceOf` / `remoteMethodOf` / `remoteNamespaceKey`，
// 后者的返回值是 cordis 关联服务名 `remote:<ns>`）。
// 业务包的客户端形态与装配观测都用它：类型面没有这些成员，读法收在这里，调用方不必各写一次断言。
export * from "./dynamic-face.ts";
// 组面就位的**读口**：消费方注入 `RemoteGroupFaces` 只声明要哪一组（`faceOf` / `when` / `require`）；
// 客户端形态类用纯函数 `groupFaceOf` / `requireGroupFace`。未就位是同一个 `RemoteGroupNotReadyError`。
export * from "./remote-group-faces.ts";
// 流面的**词汇**（`RemoteStream` / `RemoteStreamOptions` / `carrierFailure`）：承载者是本包的 `./contract`
// 与 `remote.service.ts`（上游 gateway 的 client 面）。上层（各域 ui 行）取它就走这里。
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
// 缺哪一半只做另一半，见 `RemoteGroupsDefault`）。
export { RemoteGroupsClient } from "./remote-groups.client.ts";
export { provideClientRemoteGroups } from "./remote-groups.client.ts";
// 装配面要在清单里按实现类定位/剔除这两行（`configure` / `without`），所以实现类也要出。
export { RemoteDefault } from "./remote.service.ts";
// 投影的**通用容器**（键 → 值 + seq 语义）：框架只给这个，不解释任何命名空间。
export { ProjectionValueStore, type ProjectionFace } from "./projection-store.ts";
export { RemoteGroup, remoteGroupNameOf } from "@morlay/zephyr-app/contract";
// 设置宿主面的两个实现（configForms 与 settingsSchema）：契约在 `@morlay/zephyr-ui/contract`，
// 实现归本包（client 能力的设置宿主面）。
export { ConfigFormsInMemory } from "./config-forms.fake.ts";
export { ConfigFormsDefault } from "./config-forms.service.ts";
export { provideConfigForms } from "./settings.provide.ts";
export { SettingsSchemaDefault } from "./settings-schema.service.ts";
// 右栏控制器要的「钉住资源」：`resources` 的适配行（UI 机制的缝在 `@morlay/zephyr-ui`）。
export { ResourcePinDefault } from "./resource-pin.service.ts";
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
