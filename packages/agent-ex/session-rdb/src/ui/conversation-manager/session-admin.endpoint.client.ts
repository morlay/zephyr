// `sessionAdmin` 组的**客户端形态**：只消费、不实现。
//
// 挂载归它自己（`onInit` 里 `$mount(remoteDescriptorsOf(SessionAdminEndpoint))`）：`remote.sessionAdmin` 这个名字要发布出去。
// 描述符从契约编译（与宿主侧 `registerRemoteGroup` 同一份声明），不 `$mount` 上游的 `TYPERT_REMOTE`。
// 转发走 `transport`（我们的组不经过上游 `remote` 的注册表）。
import { inject, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteClient, RemoteTransport } from "@morlay/zephyr-app/ui";
import { RemoteClientDecorator, remoteDescriptorsOf } from "@morlay/zephyr-app/contract";
import { SessionAdminEndpoint } from "@morlay/session-rdb/endpoint";

/** `sessionAdmin` 组的客户端契约实例。 */
@RemoteClientDecorator()
export class SessionAdminEndpointClient extends SessionAdminEndpoint implements OnInit {
  /** `remote.sessionAdmin` 这一面（发布给按名字读的消费方）。 */
  protected readonly remote = inject(RemoteClient);

  /** 传输：转发走它。 */
  protected readonly transport = inject(RemoteTransport);

  /**
   * 挂上这一组的 descriptor：`remote.sessionAdmin` 由它发布。
   * @param ctx - 本行 ctx：disposer 挂在它上面。
   */
  async onInit(ctx: Context): Promise<void> {
    const dispose = await this.remote.$mount({
      package: "@morlay/session-rdb",
      ...remoteDescriptorsOf(SessionAdminEndpoint),
    });
    ctx.effect(() => dispose);
  }
}
