// `McpManagerEndpoint` 的**客户端形态**：只消费、不实现。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」。
// 消费方：设置页「连接器」组（`watch` 列表 / `probe` / `restart`）。
import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { McpManagerEndpoint } from "@morlay/dsh-agent/endpoint";

/** `mcpManager` 组的客户端契约实例。 */
export class McpManagerEndpointClient extends remoteClientOf(McpManagerEndpoint) {}
