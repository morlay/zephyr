// 会话界面里「未读标记」那一行：上游 `ui-session-status` 的 **client 行**。
//
// 它把子服务发布成 `uiSession.sessionStatus`（`super(ctx, 'uiSession.sessionStatus')`），下游
// `ui-workspace`（未读标记）与 `ui-sidebar` 都按 `ctx.uiSession.sessionStatus` 读。
// 装配顺序：`provideSessionShell()`（出 `uiSession`）之后、`provideWorkspaceUi()` 之前。
import * as UiSessionStatusPlugin from "@deepseek-ai/dsh-client-ui-session-status/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteAccessClient, RemoteClient } from "@morlay/zephyr-app/ui";
import { UiSession, UiSessionStatus } from "@morlay/dsh-conversation/contract";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { SessionStatusEndpoint } from "@morlay/dsh-conversation/endpoint";
import { remoteNamespaceKey } from "@morlay/zephyr-app/ui";
import { namespaceOf, whenNamespaceOf } from "./remote-namespace.ts";
import { Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SessionStatusSlots extends fromCordis(UiSessionStatus, UiSessionStatusPlugin) {
  private readonly remote = inject(RemoteClient);

  private readonly remoteAccess = inject(RemoteAccessClient);

  private readonly sessions = inject(SessionController);

  private readonly slots = inject(Slots);

  private readonly uiSession = inject(UiSession);

  override async onInit(ctx: Context): Promise<void> {
    // 这一组的挂载归**装载行**（`SessionStatusEndpointClient` 声明了它），本行不自己 `$mount`。
    // 上游 apply 里 `new SessionReadModel(ctx.remote.sessionStatus)`：那一面要先就位，否则读它的 `.follow`
    // 就抛 `Cannot read properties of undefined (reading 'follow')`（前端表现是「提醒同步不了」）。
    await whenNamespaceOf(this.remote, SessionStatusEndpoint);
    const remote = this.remote;
    const face = namespaceOf(remote, SessionStatusEndpoint);
    if (face === undefined) {
      throw new Error(
        `${remoteNamespaceKey(SessionStatusEndpoint)} 没挂上：清单里要有 SessionStatusEndpointClient（装载行照它挂 descriptor）`,
      );
    }
    await this.mount(ctx, undefined, {
      remote,
      // 带点的名字按**字面键**给出（`fromCordis` 的 deps 校验逐字匹配）。
      remoteAccess: this.remoteAccess,
      sessions: this.sessions,
      slots: this.slots,
      uiSession: this.uiSession,
    });
  }
}
