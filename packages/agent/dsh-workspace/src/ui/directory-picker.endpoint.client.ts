// `DirectoryPickerEndpoint` 的**客户端形态**：只消费、不实现。
//
// 消费方是上游 `ui-workspace`：它的 `inject` 里写着 `remote.directoryPicker`，
// `pickDirectory()` 直接读那一面的 `pick`（`uiWorkspace.pickDirectory()` → 宿主 native chooser）。
// 宿主那组由上游 `WorkspaceController` 在 `WorkspaceRemoteHost` 里装出来，**客户端这一面没人挂**时，
// 上游行拿到的 `directoryPicker` 是 `undefined`，第一次选文件夹就炸成
// `Cannot read properties of undefined (reading 'pick')`。
//
// 挂的是本仓的契约类（`$mount({ package, ...remoteDescriptorsOf(…) })`），不挂上游那份 typert 产物：
// 那份产物里还有 `workspace` 组，挂它等于把上游的方法集并进我们的 `remote.workspace`（与
// `WorkspaceEndpointClient` 编译的那一份重复）。契约与宿主实现同源，descriptor 也只含这一组。
//
// `remote` 字段在这里显式声明：契约类不继承 `RemoteClientBase`（那个基类带 `inject(RemoteClient)`，
// 而契约被宿主侧共用，宿主没有 `remote` 这个服务）。
import { inject, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteClient, RemoteTransport } from "@morlay/zephyr-app/ui";
import {
  RemoteClientDecorator,
  groupNameOf,
  remoteDescriptorsOf,
} from "@morlay/zephyr-app/contract";
import { DirectoryPickerEndpoint } from "@morlay/dsh-workspace/endpoint";

/** `directoryPicker` 组的客户端契约实例（上游 `ui-workspace` 读的 `remote.directoryPicker` 就是它挂出来的）。 */
@RemoteClientDecorator()
export class DirectoryPickerEndpointClient extends DirectoryPickerEndpoint implements OnInit {
  /** 挂载目标：`$mount` 在这一行上，`remote.directoryPicker` 随之可用。 */
  protected readonly remote = inject(RemoteClient);

  /** 传输：生成的转发走它（我们的组不注册进上游 `remote`）。 */
  protected readonly transport = inject(RemoteTransport);

  /**
   * 挂上这一组的 descriptor：客户端形态**自己挂自己那一组**，不另开 binding / mount 行。
   * @param ctx - 本行 ctx：disposer 挂在它上面，卸载随行 fiber。
   */
  async onInit(ctx: Context): Promise<void> {
    try {
      const dispose = await this.remote.$mount({
        package: "@morlay/dsh-workspace",
        ...remoteDescriptorsOf(DirectoryPickerEndpoint),
      });
      ctx.effect(() => dispose);
    } catch (error) {
      throw new Error(`挂载 remote.${this.name} 失败：${messageOf(error)}`, { cause: error });
    }
  }

  /**
   * 这一组的组名（wire 上的 `directoryPicker`）：消费方拼 deps 键与按名字等挂载时用它。
   * @returns wire 上的组名。
   */
  get name(): string {
    return groupNameOf(this.constructor);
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
