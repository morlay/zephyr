// `SessionStatusEndpoint` 的**客户端形态**：只消费、不实现（契约类是生成物，改名跟它走）。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。
// 消费方：上游 `ui-session-status` 的 client 行（apply 里 `new SessionReadModel(ctx.remote.sessionStatus)`，
// 紧接着读 `.follow`）与我们的 `SessionStatusSlots`。

import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { SessionStatusEndpoint } from "@morlay/dsh-conversation/endpoint";

/** `sessionStatus` 组的客户端契约实例。 */
export class SessionStatusEndpointClient extends remoteClientOf(SessionStatusEndpoint) {}
