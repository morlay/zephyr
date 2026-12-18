// 会话里的子代理卡片与右侧入口（上游 `ui-subagent`）。
import * as UiSubagentPlugin from "@deepseek-ai/dsh-client-ui-subagent/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import { SidebarRight } from "../ports.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SubagentSlots extends fromCordis(UiSubagentPlugin, {
  deps: {
    sessions: SessionController,
    uiWorkspace: UiWorkspace,
    slots: Slots,
    locale: Locale,
    sidebarRight: SidebarRight,
  },
}) {}
