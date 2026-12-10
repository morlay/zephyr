// `sessionEdit` 组的**客户端形态**：只消费、不实现（与 `sessionAdmin` 那份同形）。
//
// 挂载归它自己（`onInit` 里 `$mount(remoteDescriptorsOf(SessionEditEndpoint))`）：`remote.sessionEdit` 这个名字要发布出去。
import { inject, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteClient, RemoteTransport } from "@morlay/zephyr-app/ui";
import { RemoteClientDecorator, remoteDescriptorsOf } from "@morlay/zephyr-app/contract";
import { SessionEditEndpoint } from "@morlay/session-rdb/endpoint";

/** `sessionEdit` 组的客户端契约实例。 */
@RemoteClientDecorator()
export class SessionEditEndpointClient extends SessionEditEndpoint implements OnInit {
  /** `remote.sessionEdit` 这一面。 */
  protected readonly remote = inject(RemoteClient);

  /** 传输：转发走它。 */
  protected readonly transport = inject(RemoteTransport);

  /**
   * 挂上这一组的 descriptor。
   * @param ctx - 本行 ctx：disposer 挂在它上面。
   */
  async onInit(ctx: Context): Promise<void> {
    const dispose = await this.remote.$mount({
      package: "@morlay/session-rdb",
      ...remoteDescriptorsOf(SessionEditEndpoint),
    });
    ctx.effect(() => dispose);
  }
}
