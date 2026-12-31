// UI 机制的**唯一装配入口**（`provideUi`）：插槽与渲染面 + 布局 / 主题 / 字典 / 快捷键 / 右键菜单 /
// 文件拖拽 / 响应式 / 右栏动作面，全量一次装。
//
// 本仓装配不经过上游 Loader，所以不写 `dsh.client`：行字段没有消费者。
// 清单只出条目；要改某一行用 feature 覆盖：`provideUi(configure(SidebarRightDefault, { onScreenScope: "session" }))`。
// 行与行的先后由 `inject` 边拓扑排序决定（`Theme` 注入 `configForms`、`Layout` 注入 `theme` …）。
//
// **主题样式也在这里注册一次**——但注册点是本面出口 `./index.ts` 的副作用 import（`theme/theme.css.ts`）：
// `src/ui` 面不许跨面引 `src/theme`（面矩阵 / 面入口判据），装配面引 `@morlay/zephyr-ui/ui` 即带上；
// 不走这个出口的手写装配要自己 `import "@morlay/zephyr-ui/theme"` 一次。
import { configure, provide } from "@morlay/zephyr";
import { dictionaryTranslateOf } from "@morlay/zephyr-ui/contract";
import {
  ContextMenuButtonSeat,
  ContextMenusBehavior,
  ContextMenusRootStandard,
  MenuOverlaySeat,
} from "./context-menus.ts";
import { FileDragBehavior, FileDragFeedbackSeat } from "./file-drag.ts";
import { LayoutDefault } from "./layout.service.ts";
import { ContextMenuDictionary } from "./locales/dsh-client-ui-context-menu.locales.ts";
import { FileDragDictionary } from "./locales/dsh-client-ui-file-drag.locales.ts";
import { LocaleRegistrarDefault } from "./locale-registrar.service.ts";
import { LocaleDefault } from "./locale.service.ts";
import { ShortcutsDefault } from "./shortcuts.service.ts";
import {
  SidebarRightTabsDefault,
  SidebarRightTabsHandleDefault,
} from "./sidebar-right-tabs.service.ts";
import {
  RightbarDictionary,
  SidebarRightDefault,
  SidebarRightSurfacesDefault,
} from "./sidebar-right.service.ts";
import { SlotRegistrarDefault } from "./slot-registrar.service.ts";
import { SlotLedgerDefault, SlotRendererInstaller, SlotScopesDefault } from "./slots.provide.ts";
import { SlotsDefault } from "./slots.service.ts";
import { ThemeDefault } from "./theme.service.ts";
import { UiRendererDefault } from "./ui-renderer.service.ts";
import { UiResponsiveDefault } from "./ui-responsive.service.ts";

/**
 * UI 机制的全量装配。
 * @param features - 行变换（`configure(...)` / `without(...)`）。
 * @returns provider 清单。
 */
export const provideUi = provide(
  [
    SlotsDefault,
    SlotLedgerDefault,
    SlotScopesDefault,
    SlotRendererInstaller,
    UiRendererDefault,
    LayoutDefault,
    ThemeDefault,
    LocaleDefault,
    ShortcutsDefault,
    ContextMenusBehavior,
    MenuOverlaySeat,
    ContextMenuButtonSeat,
    ContextMenusRootStandard,
    FileDragBehavior,
    FileDragFeedbackSeat,
    // 字典令牌：`inject(字典类)` 得到字典实例（.t 是翻译函数，懒解析 locale 服务）。
    { provide: ContextMenuDictionary, useFactory: dictionaryTranslateOf(ContextMenuDictionary) },
    { provide: FileDragDictionary, useFactory: dictionaryTranslateOf(FileDragDictionary) },
    { provide: RightbarDictionary, useFactory: dictionaryTranslateOf(RightbarDictionary) },
    UiResponsiveDefault,
    SidebarRightTabsDefault,
    SidebarRightTabsHandleDefault,
    SidebarRightDefault,
    SidebarRightSurfacesDefault,
    SlotRegistrarDefault,
    LocaleRegistrarDefault,
  ],
  // 右栏的 `onScreenScope` 默认 `root`（框架不认识域）；会话域的装配传 `configure(SidebarRightDefault, {
  // onScreenScope: "session" })` 覆盖。
  [configure(SidebarRightDefault, { onScreenScope: "root" })],
);
