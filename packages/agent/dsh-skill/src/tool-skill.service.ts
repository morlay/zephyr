// ToolSkill（工具/策略实现行）。
//
// 宿主能力服务（extends fromCordis(<非端点契约>)）归**包根**；装配面仍从 ./server 取同一个名字。
import { AgentScoped } from "@morlay/dsh-agent";
import { Agents, Tools, WorkingDirectory } from "@morlay/dsh-agent/contract";
import * as ToolSkillPlugin from "@deepseek-ai/dsh-tool-skill";
import { Skills } from "@morlay/dsh-skill/contract";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

@AgentScoped()
@Injectable()
export class ToolSkill extends fromCordis(ToolSkillPlugin, {
  deps: { agents: Agents, tools: Tools, skills: Skills, workingDirectory: WorkingDirectory },
}) {}
