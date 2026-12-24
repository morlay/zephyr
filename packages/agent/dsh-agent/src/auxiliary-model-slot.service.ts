// 辅助模型的任务偏好行（`auxiliary-model-<task>` 命名空间）：把任务自己的 `model` / `reasoningEffort`
// 偏好注册进 `auxiliaryModel`（`registerPreference`）。
//
// 上游的 slot 插件（`@deepseek-ai/dsh-auxiliary-model/slot`）按 cordis Loader 的行 id 取任务名；本装配
// 没有 Loader 行 id，所以这一行用它的 `Config` schema、自写 `apply`（任务名写在行上）。
import * as AuxiliarySlotPlugin from "@deepseek-ai/dsh-auxiliary-model/slot";
import type { Config as AuxiliarySlotConfig } from "@deepseek-ai/dsh-auxiliary-model/slot";
import type { AuxiliaryModel as AuxiliaryModelService } from "@deepseek-ai/dsh-auxiliary-model";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SettingDeclaration as Setting, settingRow } from "@morlay/dsh-setting";
import { AuxiliaryModel } from "@morlay/dsh-agent/contract";

/**
 * 一行任务偏好的上游插件形状：把任务的偏好读取函数注册进 `auxiliaryModel`。
 * @param task - 任务名（与 `bindSlot` 声明时的 `id` 一致）。
 * @returns 上游插件对象（函数形态：`apply(ctx, config)`）。
 */
function preferencePluginOf(task: string) {
  return {
    name: "auxiliary-model-slot",
    inject: ["auxiliaryModel"],
    apply(
      ctx: Context & { readonly auxiliaryModel: AuxiliaryModelService },
      config: AuxiliarySlotConfig,
    ): void {
      const model = config.model;
      const reasoningEffort = config.reasoningEffort;
      ctx.effect(() =>
        ctx.auxiliaryModel.registerPreference(task, () => ({
          model: model.get(),
          reasoningEffort: reasoningEffort.get(),
        })),
      );
    },
  };
}

/** 会话标题的任务偏好行（`auxiliary-model-session-title` 命名空间）。 */
@Injectable()
@Setting({ ns: "auxiliary-model-session-title", config: AuxiliarySlotPlugin.Config })
export class AuxiliaryModelSessionTitle extends settingRow(
  fromCordis(preferencePluginOf("session-title"), { deps: { auxiliaryModel: AuxiliaryModel } }),
) {}
