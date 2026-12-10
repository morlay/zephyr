// `fileReferences` 组的**客户端形态**：只消费、不实现。
//
// 谁消费它：上游 `ui-reference` 的 `@` **文件候选**——`ctx.remote.fileReferences.list(sessionId, query, signal)`
// （`vendor/deepseek-harness/packages/client/ui-reference/src/client/index.ts:109`，声明在 57 行那句 `inject` 里）。
// 组没挂时那一读拿到的是 `undefined`，真机症状是输入框打 `@` 一条候选都不出，控制台一句
// `[ui-input-trigger] source "reference" candidates failed: TypeError: Cannot read properties of undefined (reading 'list')`
// ——文件候选与会话候选在同一个 `Promise.all` 里，一条抛就整批失败。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// 组名与 descriptor 全从契约来（契约上的 `loadTypertRemote` 指向上游 `/remote` 产物，与宿主侧
// `server/file-references.endpoint.ts` 同一份声明）。类里不写 `$mount`：那一步的参数（尤其 `package`，
// 上游 registry 的去重键）由各域各抄一份，正是同包两组撞键的来源。

import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { FileReferencesEndpoint } from "@morlay/dsh-conversation/endpoint";

/** `remote.fileReferences` 的客户端契约实例。 */
export class FileReferencesEndpointClient extends remoteClientOf(FileReferencesEndpoint) {
}