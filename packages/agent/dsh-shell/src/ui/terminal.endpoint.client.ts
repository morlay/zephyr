// `TerminalEndpoint` 的**客户端形态**：只消费、不实现。
//
// 方法体一个都不写：`@RemoteClientDecorator()` 的 `defineForwarder` **先走 `face()`**（`$mount` 之后的
// `remote.<组名>` 调用面：按 descriptor 拼命名参数、流式方法直接给 `RemoteStreamHandle`），所以
// 多参、流式都不需要手写转发；`face()` 没挂上时它抛在调用处（不回落 unary `invoke`，否则错点会漂到
// `this.remote.x is not a function`）。
//
// 消费方：右栏终端（`remote.terminal`）。浏览器里唯一的挂载点是装载行，域不各自 `$mount`：
// 少了那一行 `remote.terminal` 永远是 `undefined`，右栏终端打开就炸在调用处。
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。手写那一步的参数（尤其 `package`，
// 上游 registry 的**去重键**）被各域各抄一份时，同一个包的两组就撞 `typert: Remote package "X" is already registered`。
//
// `remote` 字段在这里显式声明：契约类不继承 `RemoteClientBase`（那个基类带 `inject(Remote)`，
// 而契约被宿主侧共用，宿主没有 `Remote` 这个服务）。

import { remoteNamespaceOf } from "@morlay/zephyr-app/ui";
import { groupNameOf, remoteClientOf } from "@morlay/zephyr-app/contract";
import { TerminalEndpoint } from "@morlay/dsh-shell/endpoint";

/** `terminal` 组的客户端契约实例（`ClientTerminals` 的 `remote` 参数就是它）。 */
export class TerminalEndpointClient extends remoteClientOf(TerminalEndpoint) {
  /** 调用面的来源：`remote.<组名>` 由 `Remote` 按 descriptor 回落，本类不持有上游实例。 */
  /**
   * 这一组的面挂上没有（本行 `onInit` 的 `$mount` 之后才有）。
   *
   * 这是**装配判据的读口**：消费方（与用例）靠它确认「这一面真的挂上了」，而不是等到调用时
   * 才在下游炸成 `Cannot read properties of undefined`。
   * @returns 有面时 `true`。
   */
  get mounted(): boolean {
    return remoteNamespaceOf(this.remote, this.groupName()) !== undefined;
  }

  /**
   * 组名。唯一 home 是契约上的 `@RemoteGroup({ name })`——这里从契约读，不另写一份字符串。
   * @returns wire 上的组名（`terminal`）。
   */
  private groupName(): string {
    return groupNameOf(this.constructor);
  }
}
