// `ModelsEndpoint` 的**客户端形态**：只消费、不实现。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」。
// 消费方：上游「子智能体」卡片（`inject: ['remote:models']`，模型目录）。
import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { ModelsEndpoint } from "@morlay/dsh-setting/endpoint";

/** `models` 组的客户端契约实例。 */
export class ModelsEndpointClient extends remoteClientOf(ModelsEndpoint) {}
