// ToolSkill（工具/策略实现行）。
//
// 宿主能力服务（extends fromCordis(<非端点契约>)）归**包根**；装配面仍从 ./server 取同一个名字。
import { AgentScoped } from "@morlay/dsh-agent";
import { Agents, Tools, WorkingDirectory } from "@morlay/dsh-agent/contract";
import * as ToolSkillPlugin from "@deepseek-ai/dsh-tool-skill";
import { Skills } from "@morlay/dsh-skill/contract";
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

@AgentScoped()
@Injectable()
export class ToolSkill extends fromCordis(ToolSkillPlugin) {
  agents = inject(Agents);

  tools = inject(Tools);

  skills = inject(Skills);

  workingDirectory = inject(WorkingDirectory);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      agents: this.agents,
      tools: this.tools,
      skills: this.skills,
      workingDirectory: this.workingDirectory,
    });
  }
}
