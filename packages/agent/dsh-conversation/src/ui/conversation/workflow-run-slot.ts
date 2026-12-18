// 会话里的工作流运行卡片（上游 `ui-workflow-run`）。
import * as UiWorkflowRunPlugin from "@deepseek-ai/dsh-client-ui-workflow-run/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import { UiConversation } from "./conversation.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class WorkflowRunSlot extends fromCordis(UiWorkflowRunPlugin, {
  deps: {
    uiConversation: UiConversation,
    uiWorkspace: UiWorkspace,
    slots: Slots,
    sessions: SessionController,
    locale: Locale,
  },
}) {}
