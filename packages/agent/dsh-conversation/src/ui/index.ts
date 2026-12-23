// 对话域的**浏览器半**（`@morlay/dsh-conversation/ui`）：会话界面（布局、槽位、client 侧 controller）与它的装配入口。
//
// 这一面原本在 `@morlay/dsh-session/ui`：界面属于对话域，所以整块搬到了这里（数据面留在 `dsh-session`）。
// **装配面只从这里取一个入口**：`provideConversationUi()` 内部按依赖顺序组合本包浏览器半的全部行
// （数据面 / 壳 / 侧栏与主视图 / 输入区 / 旁支会话 / 交付物 / 设置 / 权限与提问）。
// 包内自用的细分（会话目录数据面 / 壳 / 设置入口行 / 权限与提问位置 …）只在本包的用例里
// 按相对路径取，**不从 barrel 转出**：转出去只会让装配面按行拼、还得记住先后。
// 唯一的例外是设置面的两形态切换口：`provideSettingUi` 与 feature `upstreamSettingsShell`
// （装配面写 `provideConversationUi(upstreamSettingsShell)`，或直接 `[...provideSettingUi(...)]`）。
// 契约面走**包出口**（`./contract`）而不是相对路径：预编译时 `ui.js` 才会 external `contract.js`，
// 不把 `class SessionController` 再定义一份（两份定义 = 两个令牌身份，跨包按令牌注入就会找不到）。
export {
  SessionController,
  type SessionCatalog,
  type SessionCatalogState,
  type SessionRetainHandle,
  type SessionScope,
  type SessionView,
} from "@morlay/dsh-conversation/contract";
export * from "./session-controller.service.ts";
// 投影中继（本域的 `session/control` 流 → 通用 `ProjectionValueStore`）：契约与实现都在本域。
export { Projections, ProjectionsDefault } from "./projections/projections.service.ts";
export { SessionLayout } from "./session-layout.ts";
export { UiSession } from "./ui-session.token.ts";
export { SidebarRight, SidebarRightTabs } from "./ports.ts";
export * from "./conversation/index.ts";
// 两端共用的 client 契约在 **contract** 面（别的域只引 contract，不引本包的 ui）。
export type {
  ChatNodeOwnerProps,
  ChatNodeViewProps,
  ChatViewSlotProps,
  UserContentAttachment,
  UserContentData,
  UserMessageNode,
  UserTextFacts,
} from "@morlay/dsh-conversation/contract";
export * from "./input/index.ts";
// 本域浏览器面的**整装入口**（一个面一个装配函数，行与行的先后在它内部）。
export { provideConversationUi } from "./conversation-ui.provide.ts";
// 上游实验包 sidechat 的浏览器半行（`/side` 与右栏「旁支会话」页签）。
export { SidechatSlots } from "./sidechat.provide.ts";

// 设置面板（侧栏入口座位 / 模型选择 / 通用 / 外观）：界面属于会话域，数据面在 `@morlay/dsh-setting`。
// 设置页的壳、内容重放行与 `sidebar.settings` 子位置声明由 `provideSettingUi()` 内部组合，不单独转出。
export * from "./model-selection-slots.ts";
// 设置面的行（上游行 `SettingsGeneralSlots`、入口座位 `SettingsEntrySeat`、内容重放与子位置声明）都在包内，不转出；
// 出去的是两形态切换口：页面段的装配函数与切回上游形态的 feature。
export { provideSettingUi } from "./setting-ui.provide.ts";
export { upstreamSettingsShell } from "./settings-content-slots.ts";
export * from "./settings-models-slots.ts";
export * from "./settings-host.ts";
export * from "./ui-settings.token.ts";

// 权限 / 批准 / 用户提问的界面行。
export * from "./approval.service.ts";
export * from "./approval-slot.ts";
export * from "./ui-permission.service.ts";
export * from "./user-questions-slots.ts";

// 交付物的浏览器半（注册进会话界面已声明的位置）。
export * from "./deliverable.slot.ts";
// 插槽位置定义（生成物：`src/ui/slots/`，按上游包分文件，`index.ts` 统一转出）。
export * from "./slots/index.ts";
// 字典定义（生成物：`src/ui/locales/`，按上游包分文件；字典类就是令牌）。
export * from "./locales/index.ts";
