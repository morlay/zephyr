// subagent 控制工具（纯实现行，不声明契约）。
import * as ToolSubagentControlPlugin from "@deepseek-ai/dsh-tool-subagent-control";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Agents, Tools } from "@morlay/dsh-agent/contract";
import { Subagents } from "@morlay/dsh-agent/contract";

@Injectable()
export class ToolSubagentControl extends fromCordis(ToolSubagentControlPlugin, {
  deps: { tools: Tools, subagents: Subagents, agents: Agents },
}) {}
