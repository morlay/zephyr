// UI 机制的对外出口：装配入口（`provideUi` 一个，全量）、插槽注册与渲染、
// 以及布局 / 主题 / 字典 / 快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏动作面的适配行。
//
// **主题样式在这个面出口注册一次**（下面的副作用 import）：our design system 的 `--zui-*` 浅 / 深两套
// 全局主题由 `theme/theme.css.ts` 的 `createGlobalTheme` 产出，**只有那个模块被求值时才会注入 `<style>`**。
// 注册点为什么在本面出口而不是 `provide.ts`：`src/ui` 面不许跨面引 `src/theme`（面矩阵 / 面入口判据，
// 本文件是面出口所以豁免），而所有装 `provideUi()`（含 `provideClientChain()`）的应用都从
// `@morlay/zephyr-ui/ui` 取装配入口——引一次出口就带上主题样式。不走这个出口的手写装配要自己
// `import "@morlay/zephyr-ui/theme"` 一次（`vars` 从 `theme.css.ts` 转出，引入即求值）。
//
// 服务的实现在本目录，不逐个出出口。
// oxlint-disable-next-line import/no-unassigned-import -- 样式表模块求值即注册（`theme.css.ts` 没有可绑定的导出）
import "../theme/theme.css.ts";
export { provideUi } from "./provide.ts";
// 路由行是装配选择性的机制行：不在 `provideUi()` 的清单里，装配面显式装（排在页面座位之后）。
export { provideRouter } from "./router.provide.ts";
export { RouterDefault } from "./router/router.service.ts";
// 设置页（`/settings/{domain}`）：页面座位、分节视图工厂行与分节读口（侧栏入口与路由行共用）。
export { SettingsPageSeat } from "./settings/page.tsx";
export { SettingsSectionViewRow } from "./settings/section-view.row.tsx";
export {
  PluginsExtraGroups,
  type PluginsExtraGroup,
  type PluginsExtraGroupEntry,
} from "./settings/plugins/plugins-groups.ts";
export {
  SETTINGS_SECTION_KEY,
  SETTINGS_SECTION_VIEW_KEY,
  defaultSettingsSection,
  settingsSectionsOf,
  type SettingsSectionRow,
} from "./settings/defaults.ts";

// 「位置名只有运行期才知道」的注册口：`register` 是按 key 推断 props 的类型面（key 必须写死），装配器与
// 装饰器那条路走的是上游的**擦除面**。适配与形状校验在 `slot-registration.ts` 里做一次。
export {
  registerAtRuntime,
  registerFactoryAtRuntime,
  type RuntimeSlotEntry,
  type SlotEntryChildSpec,
} from "./slot-registration.ts";
export type { SlotsRuntimeFace } from "./slot-registration.ts";
// 兜底**通用** root 标准源（名字来自上游 `AppFrame` 的硬编码）：最小装配装上它，AppFrame 就能渲染。
export { RootStandardFallback, absentRootStandard } from "./root-standard-fallback.ts";
// 装配面要按实现类定位/剔除这些行（`configure` / `without`），所以实现类也出。
export { SlotsDefault } from "./slots.service.ts";
export { SlotRegistrarDefault } from "./slot-registrar.service.ts";
export {
  SlotLedgerDefault,
  SlotScopesDefault,
  SlotRendererInstaller,
  SlotsWithScopeLedger,
} from "./slots.provide.ts";
export { UiRendererDefault } from "./ui-renderer.service.ts";
export { LayoutDefault } from "./layout.service.ts";
export { ThemeDefault } from "./theme.service.ts";
export { LocaleDefault } from "./locale.service.ts";
export { LocaleRegistrarDefault } from "./locale-registrar.service.ts";
// 字典定义生成物（`src/ui/locales/`，按上游包分文件）。
export * from "./locales/index.ts";
export { ShortcutsDefault } from "./shortcuts.service.ts";
// 右键菜单与文件拖拽两条机制行（行为类 + 座位 / 工厂座位 / 标准源）。
export {
  ContextMenuButtonSeat,
  ContextMenusBehavior,
  ContextMenusRootStandard,
  MenuOverlaySeat,
} from "./context-menus.ts";
export { FileDragBehavior, FileDragFeedbackSeat } from "./file-drag.ts";
export { UiResponsiveDefault } from "./ui-responsive.service.ts";
// 装配面要 `configure(SidebarRightDefault, { onScreenScope })`：实现类与配置类型都要出。
export {
  RightbarDictionary,
  SidebarRightDefault,
  SidebarRightSurfacesDefault,
  type SidebarRightConfig,
} from "./sidebar-right.service.ts";
export {
  SidebarRightTabsDefault,
  SidebarRightTabsHandleDefault,
} from "./sidebar-right-tabs.service.ts";
// 位置定义生成物（`src/ui/slots/`，按上游包分文件）。
export * from "./slots/index.ts";
// 上游 `dsh-client-ui-settings` 的**浏览器插件**（设置面板的服务层）：本包是那一面的本地承载者，
// 各域要那行插件时从这里取（不直连上游）。
export * as UiSettingsPlugin from "@deepseek-ai/dsh-client-ui-settings/client";
