// 会话里的轨迹视图（上游 `ui-trajectory`）。
//
// 它按 cordis 服务名读 `remote.toolResults`（`watch-tool-result.ts` 的 `remote.toolResults.watch(...)`）：
// 那一组由装载行按本包 `ui/tool-results.endpoint.client.ts` 的契约挂，装配清单里形态行排在本行之前。
import * as UiTrajectoryPlugin from "@deepseek-ai/dsh-client-ui-trajectory/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiSession } from "../ui-session.token.ts";
import { UiConversation } from "./conversation.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class TrajectorySlot extends fromCordis(UiTrajectoryPlugin) {
  private readonly slots = inject(Slots);

  private readonly sessions = inject(SessionController);

  private readonly uiSession = inject(UiSession);

  private readonly uiConversation = inject(UiConversation);

  private readonly locale = inject(Locale);

  private readonly remote = inject(RemoteClient);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      slots: this.slots,
      sessions: this.sessions,
      uiSession: this.uiSession,
      uiConversation: this.uiConversation,
      locale: this.locale,
      remote: this.remote,
    });
  }
}
