// 输入区触发器（`ctx.inputTriggers`）+ slash 菜单（`conversation.input.overlay` 的 `slash-menu`）。
//
// 上游 `ui-input-trigger` 的 apply 里既 `ctx.plugin(InputTriggerService)` 又注册菜单 slot——两件事同源，
// 直接装整行（`allowSubplugins` 逐行显式允许），不再拆成两个"服务壳 + 复刻注册"。
import * as UiInputTriggerPlugin from "@deepseek-ai/dsh-client-ui-input-trigger/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { SessionController } from "@morlay/dsh-conversation/contract";
import { InputTriggers } from "./input.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class InputTriggerSlot extends fromCordis(InputTriggers, UiInputTriggerPlugin, {
  deps: { sessions: SessionController, locale: Locale, slots: Slots },
}) {}
