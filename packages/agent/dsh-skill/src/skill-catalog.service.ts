// `skills` 组的上游适配行：把上游 `SessionSkillCatalog`（`TypertRemoteService`，namespace `skills`）接管成
// 本仓的契约令牌 `SkillCatalogHost`。端点行（`server/skills.endpoint.ts`）只按契约注入它。
import { SessionSkillCatalog } from "@morlay/dsh-conversation";
import { Agents, WorkingDirectory } from "@morlay/dsh-agent/contract";
import { SessionQuery } from "@morlay/dsh-session/contract";
import { Skills } from "@morlay/dsh-skill/contract";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Typert } from "@morlay/zephyr-app";

/** 本组命名空间的契约（`remote.skills` 的宿主面）。 */
@Injectable()
export abstract class SkillCatalogHost {
  /** 上游 typert 生成的绑定描述。 */
  abstract readonly typertRemote: unknown;
}

/** 适配行：`fromCordis(契约, 上游类, { deps })`，依赖表随装配交出。 */
@Injectable()
export class SkillCatalogRow extends fromCordis(SkillCatalogHost, SessionSkillCatalog, {
  deps: {
    agents: Agents,
    sessionQuery: SessionQuery,
    typert: Typert,
    workingDirectory: WorkingDirectory,
    // `skills`：上游服务用 `ctx.get('skills')` 取技能注册表（可选读）。
    skills: Skills,
  },
}) {}
