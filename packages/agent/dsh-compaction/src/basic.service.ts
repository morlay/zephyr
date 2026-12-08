import CompactionBasicService from "@deepseek-ai/dsh-compaction-basic";
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Compaction } from "@morlay/dsh-compaction/contract";
import { Llm } from "@morlay/dsh-agent/contract";
import { Sessions, TokenMeter } from "@morlay/dsh-session/contract";

@Injectable()
export class CompactionBasic extends fromCordis(Compaction, CompactionBasicService) {
  llm = inject(Llm);

  tokenMeter = inject(TokenMeter);

  sessions = inject(Sessions);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      llm: this.llm,
      tokenMeter: this.tokenMeter,
      sessions: this.sessions,
    });
  }
}
