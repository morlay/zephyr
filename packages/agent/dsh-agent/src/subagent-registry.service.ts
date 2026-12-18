// subagent 运行时：上游 `SubagentRuntime` 经 `fromCordis` 接管。
import { SubagentRuntime } from "@deepseek-ai/dsh-subagent";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { WorkingDirectory } from "@morlay/dsh-agent/contract";
import { Subagents } from "@morlay/dsh-agent/contract";

@Injectable()
export class SubagentRegistryDefault extends fromCordis(Subagents, SubagentRuntime, {
  deps: { workingDirectory: WorkingDirectory, sessionProjections: SessionProjections },
}) {}
