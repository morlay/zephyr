// `SettingsEndpoint` 的**客户端形态**：只消费、不实现。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。手写那一步的参数（尤其 `package`，
// 上游 registry 的**去重键**）被各域各抄一份时，同一组就有多个挂载者，换个 `remote` 实现直接撞。
// 消费方：设置面板各页（上游各行的 inject 里都有 `remote.settings`）与权限行的默认档位。

import { remoteClientOf } from "@morlay/zephyr-app/contract";

import { SettingsEndpoint } from "@morlay/dsh-setting/endpoint";

/** `settings` 组的客户端契约实例。 */
export class SettingsEndpointClient extends remoteClientOf(SettingsEndpoint) {}
