// `sidechat` 组的客户端形态：挂载归装载行（`RemoteGroupsClient.mountNew` 扫 `remoteGroupInstancesOf` → `$mount`），
// 本类不写 `$mount`；消费方注入契约令牌 `SidechatEndpoint`（不是这个实现类）。
import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { SidechatEndpoint } from "@morlay/dsh-conversation/endpoint";

/** `sidechat` 组（`fork` / `archiveUnused`）的客户端形态。 */
export class SidechatEndpointClient extends remoteClientOf(SidechatEndpoint) {}
