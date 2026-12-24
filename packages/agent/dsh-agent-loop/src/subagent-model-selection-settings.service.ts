// 子智能体模型选择设置行（`subagent-model-selection-settings` 命名空间）：上游
// `SubagentModelSelectionConfig` 经 `fromCordis` 接管（无契约形态：它只发布自己的服务）。
//
// 设置页「子智能体」卡片要 `subagent` 与 `subagent-model-selection-settings` 两个命名空间都 served
// 才注册（`whileServed([SUBAGENT_NS, SUBAGENT_MODEL_SELECTION_NS])`）。
import { SubagentModelSelectionConfig } from "@deepseek-ai/dsh-tool-subagent/model-selection-settings";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SettingDeclaration as Setting, settingRow } from "@morlay/dsh-setting";

@Injectable()
@Setting({ ns: "subagent-model-selection-settings", config: SubagentModelSelectionConfig.Config })
export class SubagentModelSelectionSettings extends settingRow(
  fromCordis(SubagentModelSelectionConfig),
) {}
