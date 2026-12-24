import { provide } from "@morlay/zephyr";
import { dictionaryTranslateOf } from "@morlay/zephyr-ui/contract";
import { SettingsSchemaDefault } from "@morlay/zephyr-app/ui";
import { SettingsPageSeat, SettingsSectionViewRow } from "@morlay/zephyr-ui/ui";
// `settings` 组的客户端形态：挂载归装载行，装配面只把这一行放进去。
import {
  CredentialsEndpointClient,
  ModelsEndpointClient,
  SettingsEndpointClient,
} from "@morlay/dsh-setting/ui";
import { ConnectorsExtraGroups, McpManagerEndpointClient } from "@morlay/dsh-agent/ui";
import { WebEndpointClient } from "@morlay/dsh-web-access/ui";
import { ModelSelectionSlots } from "./model-selection-slots.ts";
import { SettingsContentSlots, SettingsSidebarSlots } from "./settings-content-slots.ts";
import { SettingsDictionary } from "./settings-dictionary.ts";
import { SettingsEntrySeat } from "./settings-general-slots.tsx";
import { SettingsHost } from "./settings-host.ts";
import { SettingsModelsSlots } from "./settings-models-slots.ts";

/**
 * 设置的**入口行**（`configForms` / `settingsSchema` 的真实现，上游 `ui-settings` 的 client 行）。
 *
 * 两半各一行：`SettingsHost` 是上游行本身（`configForms` 的契约面），`SettingsSchemaDefault` 是
 * `settingsSchema` 的令牌拥有者（上游 apply 会顺手注册它，但装配预检早于任何 onInit，令牌条目只能由
 * 清单给）。
 *
 * 装配顺序**不需要**调用方安排：内核按每行的 `inject` 声明做拓扑排序（提供者在消费者前，同层沿用
 * 清单顺序），所以 `Locale` / `Theme` 对 `ConfigForms` 的依赖会自动把本行排到它们前面。
 *
 * 与 `provideSettingUi()` 分成两段是**职责**（一个是面、一个是页面），不是给调用方的顺序约束：
 * 两段都由 `provideConversationUi()` 按依赖顺序组合。入口行这一段与 `/ui` 出口无关（出口只出
 * `provideSettingUi` 与两形态 feature `upstreamSettingsShell`）。
 */
export const provideSettingHost = provide([
  // 客户端形态排在最前：装载行扫到它才挂对应组，`SettingsHost` 的 apply 期就要读 `remote.settings`。
  // 另外三组是设置页各卡片要的关联服务（`remote:web` / `remote:credentials` / `remote:models`）。
  SettingsEndpointClient,
  CredentialsEndpointClient,
  ModelsEndpointClient,
  McpManagerEndpointClient,
  WebEndpointClient,
  // 「插件」分节的「连接器」分组（MCP 管理器里的服务器）。
  ConnectorsExtraGroups,
  SettingsHost,
  SettingsSchemaDefault,
]);

/**
 * 设置的**页面、内容与侧栏入口**：zephyr 页面壳（`/settings/{domain}`）、上游 `ui-settings-general` 的内容
 * 贡献与侧栏入口座位，以及输入区的模型选择器。
 *
 * **默认形态不装上游 `SettingsGeneralSlots` 行**（那一行整插件：内容与 dialog 壳一起，壳与页面座位二选一）；
 * 不装路由行的装配传 `upstreamSettingsShell` 换回上游形态（那时 `SettingsSectionViewRow` 不在场）。
 *
 * - `SettingsPageSeat` / `SettingsSectionViewRow`：设置页是 `main` 的 `settings` 一格；`settings.section.view`
 *   工厂与 `settings.section` 子位置声明由这两行给（与上游那一行同名，只能装一个）。
 * - `SettingsContentSlots`：只重放上游那一行的**内容**（字典、通用分节与六组、组里的条目、徽章与两条 overlay）。
 * - `SettingsSidebarSlots`：`sidebar.settings` 的 8 个子位置声明（上游挂在 `SettingsRoot` 的 children 上）。
 * - `SettingsEntrySeat`：侧栏设置入口（`sidebar.panellist` 的 `settings` 条目，新会话下面那一列面板行的位置）：
 *   点它 `layout.selectPanel("settings")` 切到 `main` 的 `settings` 一格，路由行再规范化成 `/settings/<缺省域>`；
 *   文案取 `SettingsDictionary` 令牌（清单里那条 `useFactory` 给 `.t`，字典数据由 `SettingsContentSlots` 注册）。
 *
 * 顺序同样由内核的拓扑排序决定（它读 `configForms` 与 `commandUi` 的面）；与其它清单的相对位置
 * 不靠清单位置。要剔某一行用 `without(实现类)`。两形态由 feature 切（`upstreamSettingsShell`），本段从
 * `/ui` 出口出（装配面写 `provideConversationUi(upstreamSettingsShell)` 或直接 `provideSettingUi(...)`）。
 */
export const provideSettingUi = provide([
  SettingsPageSeat,
  SettingsSectionViewRow,
  SettingsContentSlots,
  SettingsSidebarSlots,
  // 侧栏设置入口的座位（`sidebar.panellist` 的 `settings` 条目）：不装路由行时它自己不注册。
  SettingsEntrySeat,
  // 设置面字典的令牌（`inject(SettingsDictionary)` 得 `.t`）：入口座位与通用分节的文案经它取。
  { provide: SettingsDictionary, useFactory: dictionaryTranslateOf(SettingsDictionary) },
  SettingsModelsSlots,
  ModelSelectionSlots,
]);
