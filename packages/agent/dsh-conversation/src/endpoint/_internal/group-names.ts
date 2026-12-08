// 生成出来的三个组的 **wire 组名助手**：组名的唯一 home 是契约类上的 `@RemoteGroup({ name })`。
//
// 生成器只投影「契约类 + 装饰器」这一层，`xxxGroupName()` 这种**取值面**它不产：它不知道谁会按组名
// 等命名空间（`remote.whenNamespace`）、谁会把它塞进 deps 键。而组名的字面量只许出现在装饰器里，
// 所以这里只做 `groupNameOf` 转发——消费方写 `xxxGroupName()` 就不会出现第二份会漂的字面量。
//
// `fileReferences` 那一组的生成物跟着上游 `@deepseek-ai/dsh-file-reference` 走：它在**本包的 `./endpoint`**
// （分域改了，端点不再由会话域产出），这里按同包的相对路径取组名。
import { groupNameOf } from "@morlay/zephyr-app/contract";
import { FileReferencesEndpoint } from "../file-references.endpoint.ts";
import { SessionReferenceResolverEndpoint } from "../session-reference-resolver.endpoint.ts";
import { SessionStatusEndpoint } from "../session-status.endpoint.ts";

/**
 * `fileReferences` 的组名（唯一的 home 是生成物 `FileReferencesEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function fileReferencesGroupName(): string {
  return groupNameOf(FileReferencesEndpoint);
}

/**
 * `sessionReferenceResolver` 的组名（唯一的 home 是生成物 `SessionReferenceResolverEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function sessionReferenceGroupName(): string {
  return groupNameOf(SessionReferenceResolverEndpoint);
}

/**
 * `sessionStatus` 的组名（唯一的 home 是生成物 `SessionStatusEndpoint` 上的 `@RemoteGroup`）。
 * @returns wire 组名。
 */
export function sessionStatusGroupName(): string {
  return groupNameOf(SessionStatusEndpoint);
}
