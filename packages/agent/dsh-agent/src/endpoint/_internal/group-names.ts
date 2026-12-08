// 生成出来的两个组的 **wire 组名助手**：组名的唯一 home 是契约类上的 `@RemoteGroup({ name })`。
//
// 生成器只投影「契约类 + 装饰器」这一层，`xxxGroupName()` 这种**取值面**它不产：它不知道谁会按组名
// 等命名空间、谁会把它塞进 deps 键（`remoteNamespaceKey(...)`）。组名的字面量只许在装饰器出现一次，
// 所以这里只做 `groupNameOf` 转发。
import { groupNameOf } from "@morlay/zephyr-app/contract";
import { LlmEndpoint } from "../llm.endpoint.ts";
import { SubagentsEndpoint } from "../subagents.endpoint.ts";

/**
 * `llm` 的组名（唯一的 home 是生成物 `LlmEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function llmGroupName(): string {
  return groupNameOf(LlmEndpoint);
}

/**
 * `subagents` 的组名（唯一的 home 是生成物 `SubagentsEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function subagentsGroupName(): string {
  return groupNameOf(SubagentsEndpoint);
}
