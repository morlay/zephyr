// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 本包的端点面**没有任何生成物**：生成器对 `@morlay/dsh-skill` 不产 endpoint——`skills` 那一组的上游
// `@deepseek-ai/dsh-api-session-controller`（`SessionSkillCatalog`，namespace `skills`）在 `DOMAINS` 里归
// `@morlay/dsh-session`，声明面（生成物 `SkillsEndpoint`）在那边，本包只有宿主实现。
//
// 所以这里只剩一样东西：`group-names.ts` —— `skillsGroupName()` 是 `groupNameOf(SkillsEndpoint)` 的一行
// 包装，生成器不产取值面；浏览器半与宿主实现都从 `@morlay/dsh-skill/endpoint` 取组名，
// 让它们各自去引会话域的出口就是第二个 home。
export * from "./group-names.ts";
