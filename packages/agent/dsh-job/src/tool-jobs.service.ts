// ToolJobs（工具/策略实现行）。
//
// 宿主能力服务（`fromCordis(<非端点契约>)`）住**包根**：`server/` 只放端点实现与 api 注册行。
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import * as ToolJobsPlugin from "@deepseek-ai/dsh-tool-jobs";
import { Jobs } from "@morlay/dsh-job/contract";
import { AgentScoped } from "@morlay/dsh-agent";
import { SystemPrompt as SystemPromptContract, Tools } from "@morlay/dsh-agent/contract";

@AgentScoped()
@Injectable()
export class ToolJobs extends fromCordis(ToolJobsPlugin) {
  tools = inject(Tools);

  jobs = inject(Jobs);

  systemPrompt = inject(SystemPromptContract);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      tools: this.tools,
      jobs: this.jobs,
      systemPrompt: this.systemPrompt,
    });
  }
}
