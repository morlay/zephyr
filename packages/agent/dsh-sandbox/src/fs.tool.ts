// `read` / `write` / `edit` 工具行：把文件系统的能力交给上游 `tool-fs`。
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import * as ToolFsPlugin from "@deepseek-ai/dsh-tool-fs";
import { Fs } from "@morlay/dsh-fs/contract";
import { AgentScoped } from "@morlay/dsh-agent";
import { SystemPrompt, Tools, WorkingDirectory } from "@morlay/dsh-agent/contract";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";

@AgentScoped()
@Injectable()
export class ToolFs extends fromCordis(ToolFsPlugin, {
  deps: {
    tools: Tools,
    fs: Fs,
    systemPrompt: SystemPrompt,
    workingDirectory: WorkingDirectory,
    // 上游在 apply 里读 `ctx.sandboxPolicy` 判定「文件系统是否被约束」：受限时必须显式交进去。
    sandboxPolicy: SandboxPolicy,
  },
}) {}
