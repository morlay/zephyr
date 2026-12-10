// `DirectoryPickerEndpoint` 的**客户端形态**：只消费、不实现。
//
// 消费方是上游 `ui-workspace`：它的 `inject` 里写着 `remote.directoryPicker`，
// `pickDirectory()` 直接读那一面的 `pick`（`uiWorkspace.pickDirectory()` → 宿主 native chooser）。
// 宿主那组由上游 `WorkspaceController` 在 `WorkspaceRemoteHost` 里装出来，**客户端这一面没人挂**时，
// 上游行拿到的 `directoryPicker` 是 `undefined`，第一次选文件夹就炸成
// `Cannot read properties of undefined (reading 'pick')`。
//
// descriptor 从**本包的契约类**来（`loadTypertRemote` 指的是上游 `directoryPicker` 那一组）：契约与宿主实现同源，
// 不把上游那份产物里的兄弟组（`workspace`）并进我们的 `remote.workspace`。
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。手写那一步的参数（尤其 `package`，
// 上游 registry 的**去重键**）被各域各抄一份时，同一个包的两组就撞 `typert: Remote package "X" is already registered`。

import { groupNameOf, remoteClientOf } from "@morlay/zephyr-app/contract";
import { DirectoryPickerEndpoint } from "@morlay/dsh-workspace/endpoint";

/** `directoryPicker` 组的客户端契约实例（上游 `ui-workspace` 读的 `remote.directoryPicker` 就是它挂出来的）。 */
export class DirectoryPickerEndpointClient extends remoteClientOf(DirectoryPickerEndpoint) {
  /**
   * 这一组的组名（wire 上的 `directoryPicker`）：消费方拼 deps 键与按名字等挂载时用它。
   * @returns wire 上的组名。
   */
  get name(): string {
    return groupNameOf(this.constructor);
  }
}
