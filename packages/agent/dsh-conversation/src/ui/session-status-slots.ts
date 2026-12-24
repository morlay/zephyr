// 会话界面里「未读标记」那一行：上游 `ui-session-status` 的 **client 行**。
//
// 它把子服务发布成 `uiSession:sessionStatus`（`super(ctx, 'uiSession:sessionStatus')`），下游
// `ui-workspace`（未读标记）与 `ui-sidebar` 都按 `ctx.uiSession.sessionStatus` 读。
// 装配顺序：`provideSessionShell()`（出 `uiSession`）之后、`provideWorkspaceUi()` 之前。
import * as UiSessionStatusPlugin from "@deepseek-ai/dsh-client-ui-session-status/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteAccessClient, RemoteClient, RemoteGroupFaces } from "@morlay/zephyr-app/ui";
import { UiSession, UiSessionStatus } from "@morlay/dsh-conversation/contract";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { SessionStatusEndpoint } from "@morlay/dsh-conversation/endpoint";
import { Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SessionStatusSlots extends fromCordis(UiSessionStatus, UiSessionStatusPlugin, {
  // 上游名 → 令牌：派生字段名就是上游名，`mount` 从派生字段算 deps。
  deps: {
    remote: RemoteClient,
    remoteAccess: RemoteAccessClient,
    sessions: SessionController,
    slots: Slots,
    uiSession: UiSession,
  },
}) {
  /** 组面就位的读口：注入它就把本行排到装载行之后（装配期的依赖边），不再自己轮询。 */
  private readonly faces = inject(RemoteGroupFaces);

  override async onInit(ctx: Context): Promise<void> {
    // 这一组的挂载归**装载行**（`SessionStatusEndpointClient` 声明了它），本行不自己 `$mount`。
    // 上游 apply 里 `new SessionReadModel(ctx.remote.sessionStatus)`：那一面要先就位，否则读它的 `.follow`
    // 就抛 `Cannot read properties of undefined (reading 'follow')`（前端表现是「提醒同步不了」）；
    // 等不到时读口抛统一错误面（`RemoteGroupNotReadyError`，带 `remote.sessionStatus`）。
    await this.faces.require(SessionStatusEndpoint);
    await this.mount(ctx);
  }
}
