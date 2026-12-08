// `skills` 组的 **wire 组名助手**：组名的唯一 home 是生成物 `SkillsEndpoint` 上的 `@RemoteGroup({ name })`。
//
// 生成器只投影「契约类 + 装饰器」这一层，`xxxGroupName()` 这种**取值面**它不产：它不知道谁会按组名
// 等命名空间、谁会把它塞进 deps 键（`remoteNamespaceKey(…)`）。组名的字面量只许出现在装饰器里。
//
// 契约类本身在 `@morlay/dsh-session/endpoint`（`skills` 组上游归会话域，声明面全局唯一）；本包只留这一层，
// 因为浏览器半（`ui/skill-slots.ts`）要从 `@morlay/dsh-skill/endpoint` 取组名，而它不该反向依赖别的域。
import { groupNameOf } from "@morlay/zephyr-app/contract";
import { SkillsEndpoint } from "@morlay/dsh-session/endpoint";

/**
 * `skills` 的组名（唯一的 home 是 `SkillsEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function skillsGroupName(): string {
  return groupNameOf(SkillsEndpoint);
}
