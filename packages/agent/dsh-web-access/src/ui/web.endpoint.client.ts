// `WebEndpoint` 的**客户端形态**：只消费、不实现。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」。
// 消费方：上游「网页搜索与获取」卡片（`inject: ['remote:web']`，提供方列表与 `web/providers-changed` 事件）。
import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { WebEndpoint } from "@morlay/dsh-web-access/endpoint";

/** `web` 组的客户端契约实例。 */
export class WebEndpointClient extends remoteClientOf(WebEndpoint) {}
