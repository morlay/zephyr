// ToolFsSearch（工具/策略实现行）。
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import * as ToolFsSearchPlugin from "@deepseek-ai/dsh-tool-fs-search";
import { Subprocess } from "@morlay/dsh-subprocess/contract";
import { AgentScoped } from "@morlay/dsh-agent";
import { SystemPrompt, Tools, WorkingDirectory } from "@morlay/dsh-agent/contract";

@AgentScoped()
@Injectable()
export class ToolFsSearch extends fromCordis(ToolFsSearchPlugin, {
  deps: {
    tools: Tools,
    systemPrompt: SystemPrompt,
    subprocess: Subprocess,
    workingDirectory: WorkingDirectory,
  },
}) {}
