// 输入区的一行（上游 `ui-commands` / `ui-reference` / `ui-skill` / `ui-plan`）。
import * as UiReferencePlugin from "@deepseek-ai/dsh-client-ui-reference/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiConversation } from "../conversation/conversation.token.ts";
import { SidebarRight } from "../ports.ts";
import { InputTriggers } from "../input/input.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class ReferenceSlot extends fromCordis(UiReferencePlugin, {
  deps: {
    inputTriggers: InputTriggers,
    locale: Locale,
    sessions: SessionController,
    remote: RemoteClient,
    sidebarRight: SidebarRight,
    slots: Slots,
    uiConversation: UiConversation,
  },
}) {}
