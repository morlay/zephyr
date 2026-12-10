// upload 域的**浏览器半装配**：附件上传运行时 + `fileUploads` 组的客户端形态。
//
// 这一行要 `remote`（组由装载行挂）与会话界面的输入区就位，装配面把它排在
// 会话域整装入口（`provideConversationUi()`）之后。
import { provide, type ProviderList } from "@morlay/zephyr";
import { FileUploadsEndpointClient } from "./file-uploads.endpoint.client.ts";
import { FileUploadRuntime } from "./file-upload-runtime.ts";

/**
 * 附件上传的行清单。
 * @returns provider 清单。
 */
export function provideFileUploadUi(): ProviderList {
  return provide([FileUploadsEndpointClient, FileUploadRuntime])();
}
