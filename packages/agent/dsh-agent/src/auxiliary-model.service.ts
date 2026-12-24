// 辅助模型（`auxiliary-model` 命名空间）：共享默认辅助模型与各任务偏好的宿主服务（上游 `AuxiliaryModel`）。
//
// 任务（会话标题 / 时间线报告 / 翻译 …）由各自的插件经 `AuxiliaryModel.bindSlot` 声明（会话标题那条在
// `session-title-first-prompt-llm` 里）；每个任务的独立偏好行是 `auxiliary-model-<task>`（见同目录的
// `auxiliary-model-slot.service.ts`）。
import { AuxiliaryModel as AuxiliaryModelUpstream } from "@deepseek-ai/dsh-auxiliary-model";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SettingDeclaration as Setting, settingRow } from "@morlay/dsh-setting";
import { AuxiliaryModel, Llm } from "@morlay/dsh-agent/contract";

@Injectable()
@Setting({ ns: "auxiliary-model", config: AuxiliaryModelUpstream.Config })
export class AuxiliaryModelDefault extends settingRow(
  fromCordis(AuxiliaryModel, AuxiliaryModelUpstream, { deps: { llm: Llm } }),
) {}
