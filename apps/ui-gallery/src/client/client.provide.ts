// 应用侧的 client 装配（**只有装配**）：框架链 + 陈列页座位 + 它要的两条最小面。
//
// 行的形状与默认值归各域包：本清单只决定装哪些行、为什么。
import type { ProviderEntry } from "@morlay/zephyr";
import { ConfigFormsInMemory, provideClientChain } from "@morlay/zephyr-app/ui";
import { GalleryPageSeat } from "@morlay/zephyr-ui/gallery";
import { RootStandardFallback } from "@morlay/zephyr-ui/ui";

/**
 * 应用侧 client 清单：框架链（含 `provideUi()` 全量：slots / 渲染面 / 布局行 / 主题行 / 字典 / 快捷键…）
 * + 陈列页要的两条最小行 + 座位行。
 *
 * - 主题 8 张表：`provideClientChain()` 里的 `provideUi()` 会激活 `ThemeDefault`（`fromCordis` 接管
 *   `ui-theme/client`），其模块顶层 import 把 8 张样式表带进来并调 `installThemeStyles`；
 * - `ConfigFormsInMemory`：主题 / 字典行的 `inject` 名单里有 `configForms`。真实现归业务包
 *   （对话域的 `SettingsHost`），本 app 不引业务包，所以给框架层自带的不可写替身
 *   （`get()` 给恒空表单，主题的写操作 `set()` 返回 false，但本地状态照常生效并 emit `theme/change`）；
 * - `RootStandardFallback`：布局壳（`LayoutFrame`）读 root 标准 props 的 `useSessions`，缺了渲染器直接抛；
 *   本 app 没有会话域，用它给的空投影；
 * - `GalleryPageSeat`：陈列页坐 `main` 的默认格（`conversation`），主题服务由它 `inject` 后传给页面。
 *
 * **无需 `session` scope 的兜底行**：`renderRoot` 无条件包 `<ScopeProvider scope="session-maybe">`，
 * 但机制层已经兜底——`provideUi()` 的 `SlotRendererInstaller` 装的渲染器在 `host.scope` 缺 adapter 时
 * 返回空投影（不写 `SlotScopes` 台账，真 adapter 装入/撤销照旧）。所以本 app 不装会话域、也不装夹具行。
 * @returns provider 清单。
 */
export function galleryClientProviders(): ProviderEntry[] {
  return [ConfigFormsInMemory, ...provideClientChain(), RootStandardFallback, GalleryPageSeat];
}
