// `fileUploads` 的宿主行：上游 `FileUploads` 本身就是完整服务（`super(ctx, 'fileUploads')`、注册 HTTP
// 上传路由与命令回执解析器、观察会话事件），本包不重新实现，只把它接到我们已装的四个服务上。
//
// 令牌绑在契约 `FileUploads`（注册名 `fileUploads`）：消费方注入契约，实现类只出现在装配清单里。
import { FileUploads as FileUploadsUpstream } from "@deepseek-ai/dsh-client-file-upload";
import { Agents } from "@morlay/dsh-agent/contract";
import { Attachments } from "@morlay/dsh-attachment/contract";
import { Commands } from "@morlay/dsh-command/contract";
import { Connection } from "@morlay/zephyr-app";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { FileUploads } from "@morlay/dsh-upload/contract";

@Injectable()
export class FileUploadStoreDefault extends fromCordis(FileUploads, FileUploadsUpstream) {
  private readonly agents = inject(Agents);

  private readonly attachments = inject(Attachments);

  private readonly commands = inject(Commands);

  private readonly connection = inject(Connection);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      agents: this.agents,
      attachments: this.attachments,
      commands: this.commands,
      connection: this.connection,
    });
  }
}
