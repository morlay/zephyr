// `session` 组的**挂载行**：把这一组的 wire descriptor 挂到 `RemoteClient` 上，`remote.session` 面才存在。
//
// 为什么本包自己挂：契约面把「组的声明」与「组的挂载」分开——谁消费 `remote.session`，谁就必须先让它存在。
// 会话目录行（`SessionControllerDefault`）与投影中继都按组名读这一面，而它们的 `onInit` 是同步的；
// 挂载行排在它们之前，装配顺序就是依赖序。
//
// descriptor 从**本包的契约类**编译（`remoteDescriptorsOf(SessionEndpoint)`，与宿主侧 `registerRemoteGroup`
// 同一份声明）：不 `$mount` 上游那份 `TYPERT_REMOTE` 产物——那是上游控制器的声明，不是我们的 wire 契约。
// 与 `dsh-workspace` / `dsh-shell` 的端点客户端同一做法。
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { remoteDescriptorsOf } from "@morlay/zephyr-app/contract";
import { SessionEndpoint } from "@morlay/dsh-session/endpoint";

/** `remote.session` 的挂载行（只挂 descriptor，不实现任何方法）。 */
@Injectable()
export class SessionGroupMount implements OnInit {
  private readonly remote = inject(RemoteClient);

  /**
   * 挂上这一组。
   * @param ctx - 本行 ctx：disposer 挂在它上面，卸载随行 fiber。
   * @returns 装配完成。
   */
  async onInit(ctx: Context): Promise<void> {
    const dispose = await this.remote.$mount({
      package: "@morlay/dsh-conversation",
      ...remoteDescriptorsOf(SessionEndpoint),
    });
    ctx.effect(() => dispose);
  }
}
