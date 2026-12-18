// 会话里的密钥打码（上游 `ui-secret-mask`）。
import * as UiSecretMaskPlugin from "@deepseek-ai/dsh-client-ui-secret-mask/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { UiConversation } from "./conversation.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SecretMaskSlot extends fromCordis(UiSecretMaskPlugin, {
  deps: { locale: Locale, slots: Slots, uiConversation: UiConversation },
}) {}
