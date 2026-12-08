// 端口的**同进程实现**：直接接真命令注册表（上游 `CommandRuntime` 的适配实例），中间不经过 wire。
//
// 这是包 API 的一部分（不是测试辅助）：单机模式与集成测试都用它——两端在同一个进程里时，
// `CommandCatalog` 就是注册表的一层薄封装，没有理由再绕一次 wire。
// 生产里浏览器那一侧用 `RemoteCommandCatalog` / `RemoteCommandRunner`（走 `remote.commands.*`），
// 契约与形状完全一致，换的只是「怎么到达注册表」。
//
// 注入的是**契约** `Commands`（`ctx.commands`）：实现类（`CommandRegistryDefault`）只出现在装配清单里。
import { inject, Injectable } from "@morlay/zephyr";
import type { SessionId } from "@morlay/dsh-session/endpoint";
import { Agents } from "@morlay/dsh-agent/contract";
import type { CommandDescriptor } from "@deepseek-ai/dsh-commands/types";
import { CommandCatalog, Commands } from "@morlay/dsh-command/contract";
import { commandEntryOf } from "./command-entry-of.ts";

/** 直连注册表的目录实现：按会话解析 agent 后取它的命令。 */
@Injectable()
export class RegistryCatalog extends CommandCatalog {
  /** 注册表：注入契约（`ctx.commands`），实现类只该出现在装配清单里。 */
  private readonly registry = inject(Commands);

  private readonly agents = inject(Agents);

  async list(sessionId: SessionId): Promise<readonly CommandDescriptor[]> {
    const agent = this.agents.get(sessionId);
    if (agent === undefined) return [];
    return this.registry.list(agent).map(commandEntryOf);
  }
}
