// `AgentTeamsEndpoint` 的**客户端形态**：只消费、不实现（契约类是生成物，改名跟它走）。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。
// 消费方：上游 `client-ui-agent-team`（它的 ctx.inject 只认 cordis 服务名 `remote.agentTeams`，
// 少了它整块注册停在待激活——开关静默不出现，且没有任何报错）。

import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { AgentTeamsEndpoint } from "@morlay/dsh-agent-team/endpoint";

/** `agentTeams` 组的客户端契约实例。 */
export class AgentTeamsEndpointClient extends remoteClientOf(AgentTeamsEndpoint) {}
