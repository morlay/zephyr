// `ToolResultsEndpoint` 的**客户端形态**：只消费、不实现。
//
// 这一组是**本仓自造的 wire 组**（上游 `dsh-client-ui-trajectory` 只有 host 侧的 `sessionToolResults` 服务，
// 没有可挂的 remote 产物），所以 descriptor 由契约编译（`remoteDescriptorsOf`），组名只来自契约上的
// `@RemoteGroup({ name: "toolResults" })`。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，类里不写 `$mount`。
// 消费方：上游 `ui-trajectory`（`inject: [... 'remote.toolResults']`，`watch-tool-result.ts` 里
// `remote.toolResults.watch({ sessionId, seq }, signal)`）——没有这一行，那一面是 `undefined`，
// 轨迹里的工具结果流永远是空的。
import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { ToolResultsEndpoint } from "@morlay/dsh-conversation/endpoint";

/** `toolResults` 组的客户端契约实例。 */
export class ToolResultsEndpointClient extends remoteClientOf(ToolResultsEndpoint) {}
