// 会话里的轨迹视图（上游 `ui-trajectory`）。
//
// 它按 cordis 服务名读 `remote.toolResults`（`watch-tool-result.ts` 的 `remote.toolResults.watch(...)`）：
// 那一组由装载行按本包 `ui/tool-results.endpoint.client.ts` 的契约挂，装配清单里形态行排在本行之前。
import * as UiTrajectoryPlugin from "@deepseek-ai/dsh-client-ui-trajectory/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiSession } from "../ui-session.token.ts";
import { UiConversation } from "./conversation.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class TrajectorySlot extends fromCordis(UiTrajectoryPlugin, {
  deps: {
    slots: Slots,
    sessions: SessionController,
    uiSession: UiSession,
    uiConversation: UiConversation,
    locale: Locale,
    remote: RemoteClient,
  },
}) {}
