// `commands` 组的**宿主侧实现**：把注册表接到契约定义的方法上。
//
// 组名、方法名与 descriptor 都在契约 + 这个类的 `@RemoteGroup` 上，这里只写业务转发。
// 注册到 wire 由装载入口（`provideRemoteGroups()`）按声明统一做，本行不自己注册。
import { SessionId } from "@morlay/dsh-session/endpoint";
import { Agents } from "@morlay/dsh-agent/contract";
import type {
  CommandDescriptor,
  CommandExecution,
  CommandSubmitAttachment,
} from "@deepseek-ai/dsh-commands/types";
import { CommandsEndpoint } from "@morlay/dsh-command/endpoint";
import { Commands } from "@morlay/dsh-command/contract";
import { inject } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { commandEntryOf } from "./command-entry-of.ts";
import { runCommand } from "./command-execution.ts";

/** `commands` 组的宿主实现。 */
@RemoteGroup()
export class CommandEndpointDefault extends CommandsEndpoint {
  /** 注册表：注入**契约**（`ctx.commands`），不注入实现类——实现只该出现在装配清单里。 */
  private readonly registry = inject(Commands);

  private readonly agents = inject(Agents);

  override async list(sessionId: SessionId): Promise<readonly CommandDescriptor[]> {
    const agent = this.agents.get(sessionId);
    if (agent === undefined) return [];
    return this.registry.list(agent).map(commandEntryOf);
  }

  override async execute(
    sessionId: SessionId,
    line: string,
    // 附件按协议收下但本装配不消费（见债：命令附件未接线）；类型与契约一致，不宽化。
    _submittedAttachments: readonly CommandSubmitAttachment[],
  ): Promise<CommandExecution> {
    const agent = this.agents.get(sessionId);
    if (agent === undefined) throw new Error(`commands/execute: 会话 "${sessionId}" 没有 agent`);
    // wire 上是整行（上游协议）：拆名与「命令不存在」的报错都在 `runCommand` 里，规则只有一份。
    return await runCommand({
      registry: this.registry,
      agent,
      line,
      where: "commands/execute",
    });
  }
}
