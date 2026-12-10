// `DesktopFilesEndpoint` 的**客户端形态**：只消费、不实现。
//
// 消费方是上游 `ui-open-in-app`：它把 `remote.desktopFiles` 写进 inject 声明，按名字读那一面
// （`open-path.ts` 的 `this.remote.desktopFiles.open / applications / canOpen`）。
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。手写那一步的参数（尤其 `package`，
// 上游 registry 的**去重键**）被各域各抄一份时，同一个包的两组就撞 `typert: Remote package "X" is already registered`。
//
// 三个方法都是**单请求 unary**（上游描述符里 `applications` / `open` 的 wire 字段是 `request`，`canOpen` 无参），
// 与宿主侧 `registerRemoteGroup` 的 `requestOf(args)` 对称——所以这里不手写转发，`@RemoteClientDecorator()`
// 生成的转发就是对的（多参 / 流式才需要手写，见 `workspace-files.endpoint.client.ts`）。
//
// `remote` 字段在这里显式声明：契约类不继承 `RemoteClientBase`（那个基类带 `inject(RemoteClient)`，
// 而契约被宿主侧共用，宿主没有 `remote` 这个服务）。

import { groupNameOf, remoteClientOf } from "@morlay/zephyr-app/contract";
import { DesktopFilesEndpoint } from "@morlay/dsh-workspace/endpoint";

/** `desktopFiles` 组的客户端契约实例（上游 `ui-open-in-app` 读的 `remote.desktopFiles` 就是它挂出来的）。 */
export class DesktopFilesEndpointClient extends remoteClientOf(DesktopFilesEndpoint) {
  /**
   * 这一组的组名（wire 上的 `desktopFiles`）：消费方拼 deps 键与按名字等挂载时用它，不手抄字符串。
   * @returns wire 上的组名。
   */
  get name(): string {
    return groupNameOf(this.constructor);
  }
}
