// agent-team 的**宿主半**（`@morlay/dsh-agent-team/server`）：端点实现 + 装配函数。
//
// 工具行是宿主能力服务，家在包根（`../team.service.ts`）；装配面仍从这里取同一个名字。
export { TeamServiceDefault } from "./agent-teams.endpoint.ts";
export { ToolAgentTeam } from "../team.service.ts";
export { provideAgentTeam } from "./agent-team.provide.ts";
