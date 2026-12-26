// 输入区触发器：`ctx.inputTriggers`（服务行）+ 候选菜单 slot（菜单行）。
//
// 上游 0.4.0-rc.1 把触发器服务从 `ui-input-trigger` 抽到 `dsh-client-input-trigger`：新包的 `apply` 只
// `ctx.plugin(InputTriggerService)`，旧 `ui-input-trigger` 只剩菜单（`slash-menu` 那个 overlay slot）。
// 两件事不再同源，所以这里是两行：服务行提供本仓契约令牌 `InputTriggers`，菜单行排在它之后。
import * as InputTriggerPlugin from "@deepseek-ai/dsh-client-input-trigger/client";
import * as UiInputTriggerPlugin from "@deepseek-ai/dsh-client-ui-input-trigger/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { SessionController } from "@morlay/dsh-conversation/contract";
import { InputTriggers } from "./input.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class InputTriggerSlot extends fromCordis(InputTriggers, InputTriggerPlugin, {
  deps: { sessions: SessionController, locale: Locale },
}) {}

// 菜单行：上游 `ui-input-trigger` 的 `apply` 把候选菜单注册进 `conversation.input.overlay`，
// 它自己按 `ctx.inject(['slots', 'inputTriggers', 'sessions'])` 等三者齐了才注册。
@Injectable()
export class InputTriggerMenuSlot extends fromCordis(UiInputTriggerPlugin, {
  deps: { inputTriggers: InputTriggers, sessions: SessionController, locale: Locale, slots: Slots },
}) {}
