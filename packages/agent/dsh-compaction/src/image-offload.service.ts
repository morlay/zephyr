// ImageOffload（图片外置）：大图落盘、prompt 里留引用。
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import * as ImageOffloadPlugin from "@deepseek-ai/dsh-compaction-image-offload";
import { Agents } from "@morlay/dsh-agent/contract";
import { Sessions } from "@morlay/dsh-session/contract";

@Injectable()
export class ImageOffload extends fromCordis(ImageOffloadPlugin) {
  agents = inject(Agents);

  sessions = inject(Sessions);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { agents: this.agents, sessions: this.sessions });
  }
}
