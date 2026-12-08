// `DesktopFilesEndpoint` 的**客户端形态**：只消费、不实现。
//
// 这一组的消费方是上游 `ui-open-in-app`：它把 `remote.desktopFiles` 写进 inject 声明，按名字读那一面
// （`open-path.ts` 的 `this.remote.desktopFiles.open / applications / canOpen`）。我们的组不在框架的注册表里，
// 那一面只能由本行 `$mount`——`$mount` 顺带 `publishNamespace`，`remote.desktopFiles` 才成为可读的 cordis
// 服务名（少了它，装配期就报「既没交 deps、也不在 store 里的依赖」）。
//
// 挂的是**上游那份**产物（`@deepseek-ai/dsh-api-workspace-files/remote` 的 `TYPERT_REMOTE`；宿主侧实现就是
// 上游 `WorkspaceFiles` 那一行装出来的 `desktopFiles` 服务），不另从契约编译第二份：契约
// （`DesktopFilesEndpoint`）只管组名与类型，`@RemoteGroup` 的 `loadTypertRemote` 指的也正是这份产物。
// 同一份产物里还声明了 `workspaceFiles`（兄弟行 `workspace-files.endpoint.client.ts` 挂的是同一个常量）：
// 两行各挂一次是幂等的（同一份 descriptor 重登记），换来「每一行自己保证自己那一组的面存在」，不靠清单顺序。
//
// 三个方法都是**单请求 unary**（上游描述符里 `applications` / `open` 的 wire 字段是 `request`，`canOpen` 无参），
// 与宿主侧 `registerRemoteGroup` 的 `requestOf(args)` 对称——所以这里不手写转发，`@RemoteClientDecorator()`
// 生成的转发就是对的（多参 / 流式才需要手写，见 `workspace-files.endpoint.client.ts`）。
//
// `remote` 字段在这里显式声明：契约类不继承 `RemoteClientBase`（那个基类带 `inject(RemoteClient)`，
// 而契约被宿主侧共用，宿主没有 `remote` 这个服务）。
import { TYPERT_REMOTE } from "@deepseek-ai/dsh-api-workspace-files/remote";
import { inject, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteClient, RemoteTransport } from "@morlay/zephyr-app/ui";
import { RemoteClientDecorator, groupNameOf } from "@morlay/zephyr-app/contract";
import { DesktopFilesEndpoint } from "@morlay/dsh-workspace/endpoint";

/** `desktopFiles` 组的客户端契约实例（上游 `ui-open-in-app` 读的 `remote.desktopFiles` 就是它挂出来的）。 */
@RemoteClientDecorator()
export class DesktopFilesEndpointClient extends DesktopFilesEndpoint implements OnInit {
  /** 挂载目标：`$mount` 在这一行上，`remote.desktopFiles` 随之可用。 */
  protected readonly remote = inject(RemoteClient);

  /** 传输：生成的转发走它（我们的组不注册进上游 `remote`）。 */
  protected readonly transport = inject(RemoteTransport);

  /**
   * 这一组的组名（wire 上的 `desktopFiles`）：消费方拼 deps 键与按名字等挂载时用它，不手抄字符串。
   * @returns wire 上的组名。
   */
  get name(): string {
    return groupNameOf(this.constructor);
  }

  /**
   * 挂上这一组的 descriptor：客户端形态**自己挂自己那一组**，不另开 binding / mount 行。
   * @param ctx - 本行 ctx：disposer 挂在它上面，卸载随行 fiber。
   */
  async onInit(ctx: Context): Promise<void> {
    try {
      const dispose = await this.remote.$mount(TYPERT_REMOTE);
      ctx.effect(() => dispose);
    } catch (error) {
      throw new Error(
        `挂载 remote.${groupNameOf(DesktopFilesEndpoint)} 失败：${messageOf(error)}`,
        {
          cause: error,
        },
      );
    }
  }
}

/**
 * 一段错误说明：`Error` 取 `message`，其余值原样转字符串。
 * @param error - 抛出来的东西。
 * @returns 可读的一行。
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
