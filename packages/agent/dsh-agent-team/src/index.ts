// agent-team 的包根：工具行（宿主能力服务）。
//
// 三个面各有出口：契约（`AgentTeams`）在 `./contract`、端点契约（`AgentTeamsEndpoint`）在 `./endpoint`、
// 端点实现与装配函数在 `./server`、浏览器半在 `./ui`。包根**不聚合**它们——跨面转出会
// 把宿主实现拖进浏览器 bundle。
export { ToolAgentTeam } from "./team.service.ts";
