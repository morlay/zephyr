// `CommandRunner` 的**浏览器实现**：按契约走 `remote.commands.execute`。
//
// 注入**契约**（`CommandsEndpoint`）而不是客户端形态 `CommandEndpointClient`：实现类只该出现在装配清单里。
import type { SessionId } from "@morlay/dsh-session/endpoint";
import type { CommandExecution } from "@deepseek-ai/dsh-commands/types";
import { CommandsEndpoint, commandLineOf } from "@morlay/dsh-command/endpoint";
import { CommandRunner } from "@morlay/dsh-command/contract";
import { inject, Injectable } from "@morlay/zephyr";

/** 走 remote 的命令执行器。 */
@Injectable()
export class RemoteCommandRunner extends CommandRunner {
  private readonly endpoint = inject(CommandsEndpoint);

  async run(sessionId: SessionId, name: string, input?: string): Promise<CommandExecution> {
    // wire 上是**整行**（与上游客户端一致：`execute(sessionId, line, attachments)`）；`name` / `input`
    // 到这一层才拼回去，规则住在 `commandLineOf`。附件本装配不消费，给空数组。
    const execution = await this.endpoint.execute(sessionId, commandLineOf(name, input), []);
    // 契约上的 `undefined` 是「宿主解析不到这条命令」；本端口把失败写成异常（见 `CommandRunner.run`），
    // 所以在这里转换，而不是让调用方拿着 `undefined` 去猜。
    if (execution === undefined) throw new Error(`commands: 没有命令 "${name}"`);
    return execution;
  }
}
