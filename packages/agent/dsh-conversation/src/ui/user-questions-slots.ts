// 会话里的「待回答提问」卡片（上游 `ui-user-questions`）。
import * as UiUserQuestionsPlugin from "@deepseek-ai/dsh-client-ui-user-questions/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiConversation } from "./conversation/conversation.token.ts";
import { UiSession } from "./ui-session.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";
// 远端身份只从 `./endpoint`（client-safe）取：包根带三个宿主 service，浏览器半引不得。

@Injectable()
export class UserQuestionsSlots extends fromCordis(UiUserQuestionsPlugin) {
  private readonly sessions = inject(SessionController);

  private readonly remote = inject(RemoteClient);

  private readonly uiSession = inject(UiSession);

  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly uiConversation = inject(UiConversation);

  override async onInit(ctx: Context): Promise<void> {
    // `userQuestions` 组的挂载归装载行（`UserQuestionsEndpointClient` 声明了它），本行不自己 `$mount`。
    // 上游 `ui-user-questions` 按 cordis 服务名读这一面（`remote.userQuestions`）：面由装载行先挂好，本行不等。
    await this.mount(ctx, undefined, {
      sessions: this.sessions,
      remote: this.remote,
      uiSession: this.uiSession,
      slots: this.slots,
      locale: this.locale,
      uiConversation: this.uiConversation,
    });
  }
}
