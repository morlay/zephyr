import { provide } from "@morlay/zephyr";
import { SettingsSchemaDefault } from "@morlay/zephyr-app/ui";
// `settings` 组的客户端形态：挂载归装载行，装配面只把这一行放进去。
import { SettingsEndpointClient } from "@morlay/dsh-setting/ui";
import { ModelSelectionSlots } from "./model-selection-slots.ts";
import { SettingsGeneralSlots } from "./settings-general-slots.ts";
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
 * 两段都由 `provideConversationUi()` 按依赖顺序组合，**不从 barrel 转出**。
 */
export const provideSettingHost = provide([
  // 客户端形态排在最前：装载行扫到它才挂 `remote.settings`，`SettingsHost` 的 apply 期就要读那一面。
  SettingsEndpointClient,
  SettingsHost,
  SettingsSchemaDefault,
]);

/**
 * 设置的**页面位置与模型选择器**：通用页 / 模型页的槽位，以及输入区的模型选择器。
 *
 * 内部顺序：页面位置（通用页 + 模型页）→ 输入区的模型选择器（后者要 `commandUi` 有提供者）。
 *
 * 顺序同样由内核的拓扑排序决定（它读 `configForms` 与 `commandUi` 的面）；与其它清单的相对位置
 * 不靠清单位置。要剔某一行用 `without(实现类)`。同样只被 `provideConversationUi()` 组合，不转出。
 */
export const provideSettingUi = provide([
  SettingsGeneralSlots,
  SettingsModelsSlots,
  ModelSelectionSlots,
]);
