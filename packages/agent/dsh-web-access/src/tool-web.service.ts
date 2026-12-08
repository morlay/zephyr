// ToolWeb（工具/策略实现行）。
//
// 宿主能力服务（`fromCordis(<非端点契约>)`）住**包根**：`server/` 只放端点实现与 api 注册行。
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import * as ToolWebPlugin from "@deepseek-ai/dsh-tool-web";
import { SystemPrompt as SystemPromptContract, Tools } from "@morlay/dsh-agent/contract";
import { Web } from "@morlay/dsh-web-access/contract";

@Injectable()
export class ToolWeb extends fromCordis(ToolWebPlugin) {
  tools = inject(Tools);

  web = inject(Web);

  systemPrompt = inject(SystemPromptContract);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      tools: this.tools,
      web: this.web,
      systemPrompt: this.systemPrompt,
    });
  }
}
