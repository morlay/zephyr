// 技能（上游 `ui-skill`）：输入区 `/` 的技能源 + 会话里的技能行 + 右侧技能面板。
import * as UiSkillPlugin from "@deepseek-ai/dsh-client-ui-skill/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/contract";

import { InputTriggers, UiConversation } from "@morlay/dsh-conversation/contract";
import { SessionController } from "@morlay/dsh-session/endpoint";
import { Locale, SidebarRight, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SkillSlots extends fromCordis(UiSkillPlugin, {
  deps: {
    inputTriggers: InputTriggers,
    // 会话目录：别的域只认会话域的契约（`sessions`），不反向依赖对话聚合层。
    sessions: SessionController,
    slots: Slots,
    locale: Locale,
    remote: RemoteClient,
    sidebarRight: SidebarRight,
    uiConversation: UiConversation,
  },
}) {}
