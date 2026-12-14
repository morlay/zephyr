// `fileUploads` 组的**宿主实现**（wire 端点）：继承 `endpoint/` 的契约类，转发到上游 `FileUploads`。
//
// 上游 client（`ui-conversation` 的上传运行时）对 `Uint8Array` 走 **remote** 这条路：
// `remote.fileUploads.upload(sessionId, { data: base64, name? }, signal)`——descriptor 的第一个参数名是
// `agentId`（lookup，wire 上放的是 `SessionId`），第二个是 `request`。
// 宿主这边落到上游 `FileUploads.upload(agent, request, signal)`：本包的 `FileUploadStoreDefault` 已经把
// 上游实例挂上来了，这里只做「会话 → agent」的解析与结果的转发。
//
// 组名与方法名都来自契约（`@RemoteGroup` / `@RemoteMethod`），这里不出现 `"fileUploads/upload"` 这种字符串。
// descriptor 与注册到 wire 都由装载入口（`provideRemoteGroups()`）按这个类的声明统一做。
import type {
  EncodedFileUploadRequest,
  FileUploadValue,
} from "@deepseek-ai/dsh-client-file-upload/types";
import { SessionId } from "@morlay/dsh-session/contract";
import { Agents } from "@morlay/dsh-agent/contract";
import { inject, Injectable } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { FileUploads } from "@morlay/dsh-upload/contract";
import { FileUploadsEndpoint } from "@morlay/dsh-upload/endpoint";

/** `fileUploads` 组的宿主实现。 */
@RemoteGroup()
@Injectable()
export class FileUploadEndpointRow extends FileUploadsEndpoint {
  private readonly uploads = inject(FileUploads);

  private readonly agents = inject(Agents);

  /**
   * 一次编码上传：解析接收方 agent，交给上游 `upload`（它落附件并暂存回执）。
   * @param agentId - wire 上的会话身份（端点契约声明的那一格）。
   * @param request - `{ data, name? }`（`data` 是 base64；校验在上游的 zod codec 里）。
   * @returns 暂存回执与落盘的附件引用。
   */
  override async upload(
    agentId: SessionId,
    request: EncodedFileUploadRequest,
  ): Promise<FileUploadValue> {
    const found = this.agents.get(agentId);
    if (found === undefined)
      throw new Error(`fileUploads/upload: 会话 "${String(agentId)}" 没有 agent`);
    // 裸值协议（与上游 `@Remote` 一致）：失败是异常，不再包 `{ ok, value }`。
    return await this.uploads.upload(found, request, new AbortController().signal);
  }
}
