// `fileUploads` 组的**客户端形态**：只消费、不实现。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// 组名与 descriptor 全从契约来（契约上的 `loadTypertRemote` 指向上游 `dsh-client-file-upload/remote`，
// 与宿主侧 `server/file-uploads.endpoint.ts` 同一份声明）。类里不写 `$mount`——那一步的参数（尤其
// `package`，上游 registry 的去重键）被各域各抄一份，正是同包两组撞键的来源。
//
// 谁消费它：上游上传运行时按 `ctx.remote.fileUploads` 上传字节（本包另一行 `FileUploadRuntime` 把它按
// deps 交进去），所以这一组必须在浏览器的 `remote` 上挂出来。

import { remoteClientOf } from "@morlay/zephyr-app/contract";
import { FileUploadsEndpoint } from "@morlay/dsh-upload/endpoint";

/** `remote.fileUploads` 的客户端契约实例。 */
export class FileUploadsEndpointClient extends remoteClientOf(FileUploadsEndpoint) {
}