// `SessionReferenceResolverEndpoint` 的**客户端形态**：只消费、不实现（契约类是生成物，改名跟它走）。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。手写那一步的参数（尤其 `package`，
// 上游 registry 的**去重键**）被各域各抄一份时，同一个包的两组就撞 `typert: Remote package "X" is already registered`。
// 消费方：上游 `ui-reference`（`ctx.remote.sessionReferenceResolver.candidates(...)`）。
//
// 转发走 `transport`（我们的组不经过上游 `remote` 的注册表）。

import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { SessionReferenceResolverEndpoint } from "@morlay/dsh-conversation/endpoint";

/** `sessionReferenceResolver` 组的客户端契约实例。 */
export class SessionReferenceEndpointClient extends remoteClientOf(
  SessionReferenceResolverEndpoint,
) {}
