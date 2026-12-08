// 生成出来的三个组的 **wire 组名助手**：组名的唯一 home 是契约类上的 `@RemoteGroup({ name })`。
//
// 生成器只投影「契约类 + 装饰器」这一层，`xxxGroupName()` 这种**取值面**它不产：它不知道谁会按组名
// 等命名空间（`remote.whenNamespace`）、谁会把它塞进 deps 键。而组名的字面量只许出现在装饰器里，
// 所以这里只做 `groupNameOf` 转发——消费方写 `xxxGroupName()` 就不会出现第二份会漂的字面量。
//
// `fileReferences` 那一组的三份声明都并到了 `@morlay/dsh-session/endpoint`（上游 descriptor 是
// `api-session-controller` 的 `sessionFileReferences`，`DOMAINS` 归会话域），这里只按那个生成物取组名。
import { groupNameOf } from "@morlay/zephyr-app/contract";
import { FileReferencesEndpoint } from "@morlay/dsh-session/endpoint";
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
