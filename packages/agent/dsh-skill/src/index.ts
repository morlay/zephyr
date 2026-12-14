// skill 域的包根：契约 + root 行（注册表 / 文件系统来源）+ 装配模块。
// **server 实现不走这里**：`@morlay/dsh-skill/server`（端点行、wire 与 server 模块）。
//
// 包根**不聚合** `./contract`（跨面转出会把宿主实现拖进浏览器 bundle）：契约走 `@morlay/dsh-skill/contract`。
export * from "./skill.service.ts";
export * from "./filesystem.service.ts";
// 上游 `SkillRegistry` 的 plugin 类：直接转出（消费方要用的是类本身），不套一层只做转出的文件。
export { default as SkillRegistry } from "@deepseek-ai/dsh-skill";
// 会话技能目录（root 面的实现）：`server/` 的端点行与注册表行都要它，包根是它们的门面。
export * from "./skill-catalog.service.ts";
// 工具行是宿主能力服务（`extends fromCordis(<非端点契约>)`），按面的规矩归包根；装配面仍从 `./server` 取。
export * from "./tool-skill.service.ts";
