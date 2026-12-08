// `session` 组的 **wire 组名助手**：组名的唯一 home 是生成物 `SessionEndpoint` 上的 `@RemoteGroup({ name })`。
//
// 生成器只投影「契约类 + 装饰器」这一层，`xxxGroupName()` 这种**取值面**它不产：它不知道谁会按组名
// 等命名空间（`remote.whenNamespace`）、谁会把它塞进 deps 键（`remoteNamespaceKey(…)`）。
// 组名的字面量只许出现在装饰器里，所以这里只做 `groupNameOf` 转发。
import { groupNameOf } from "@morlay/zephyr-app/contract";
import { SessionEndpoint } from "../session.endpoint.ts";

/**
 * `session` 的组名（唯一的 home 是 `SessionEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function sessionGroupName(): string {
  return groupNameOf(SessionEndpoint);
}
