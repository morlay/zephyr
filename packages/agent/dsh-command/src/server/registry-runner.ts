// 端口的**同进程实现**（执行器）：直接接真命令注册表，中间不经过 wire。
//
// 单机模式与集成测试用；生产浏览器那一侧用 `RemoteCommandRunner`（走 `remote.commands.execute`）。
// 注入契约 `Commands`（`ctx.commands`）：执行入口（含 `command/run` 生命周期事件）在注册表的实现面，
// 实现类（`CommandRegistryDefault`）只出现在装配清单里。
import { inject, Injectable } from "@morlay/zephyr";
import type { SessionId } from "@morlay/dsh-session/endpoint";
import { Agents } from "@morlay/dsh-agent/contract";
import type { CommandExecution } from "@deepseek-ai/dsh-commands/types";
import { commandLineOf } from "@morlay/dsh-command/endpoint";
import { CommandRunner, Commands } from "@morlay/dsh-command/contract";
import { runCommand } from "./command-execution.ts";

/** 直连注册表的执行器实现：交给注册表自己的执行入口（它负责解析与生命周期事件）。 */
@Injectable()
export class RegistryRunner extends CommandRunner {
  /** 注册表：注入契约（`ctx.commands`），实现类只该出现在装配清单里。 */
  private readonly registry = inject(Commands);

  private readonly agents = inject(Agents);

  async run(sessionId: SessionId, name: string, input?: string): Promise<CommandExecution> {
    const agent = this.agents.get(sessionId);
    if (agent === undefined) throw new Error(`commands: 会话 "${sessionId}" 没有 agent`);
    return runCommand({
      registry: this.registry,
      agent,
      line: commandLineOf(name, input),
      where: "commands",
    });
  }
}
