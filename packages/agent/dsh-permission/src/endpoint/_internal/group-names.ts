// 两个组的 **wire 组名助手**：组名的唯一 home 是生成物契约类上的 `@RemoteGroup({ name })`。
//
// 生成器只投影「契约类 + 装饰器」这一层，`xxxGroupName()` 这种**取值面**它不产：它不知道谁会按组名等
// 命名空间、谁会把它塞进 deps 键（`remoteNamespaceKey(…)`）。组名的字面量只许在装饰器出现一次。
import { groupNameOf } from "@morlay/zephyr-app/contract";
import { PermissionPresetsEndpoint } from "../permission-presets.endpoint.ts";
import { UserQuestionsEndpoint } from "../user-questions.endpoint.ts";

/**
 * `permissionPresets` 的组名（唯一的 home 是 `PermissionPresetsEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function permissionPresetsGroupName(): string {
  return groupNameOf(PermissionPresetsEndpoint);
}

/**
 * `userQuestions` 的组名（唯一的 home 是 `UserQuestionsEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function userQuestionsGroupName(): string {
  return groupNameOf(UserQuestionsEndpoint);
}
