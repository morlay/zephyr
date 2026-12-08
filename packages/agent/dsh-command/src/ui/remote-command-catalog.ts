// `CommandCatalog` 的**浏览器实现**：按契约走 `remote.commands.list`。
//
// 它只依赖**契约**（`CommandsEndpoint`，客户端形态 `CommandEndpointClient` 是它的实现），
// 不碰宿主实现——换传输也不影响这一层。注入契约而不是实现类：实现类只该出现在装配清单里。
import type { SessionId } from "@morlay/dsh-session/endpoint";
import type { CommandDescriptor } from "@deepseek-ai/dsh-commands/types";
import { CommandCatalog } from "@morlay/dsh-command/contract";
import { CommandsEndpoint } from "@morlay/dsh-command/endpoint";
import { inject, Injectable } from "@morlay/zephyr";

/** 走 remote 的命令目录。 */
@Injectable()
export class RemoteCommandCatalog extends CommandCatalog {
  private readonly endpoint = inject(CommandsEndpoint);

  async list(sessionId: SessionId): Promise<readonly CommandDescriptor[]> {
    return this.endpoint.list(sessionId);
  }
}
