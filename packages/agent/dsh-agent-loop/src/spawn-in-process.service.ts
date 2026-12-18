// 同进程 spawn provider（纯实现行，不声明契约）。
import * as SubagentSpawnInProcessPlugin from "@deepseek-ai/dsh-subagent-spawn-in-process";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Subagents } from "@morlay/dsh-agent/contract";

@Injectable()
export class SubagentSpawnInProcess extends fromCordis(SubagentSpawnInProcessPlugin, {
  deps: { subagents: Subagents },
}) {}
