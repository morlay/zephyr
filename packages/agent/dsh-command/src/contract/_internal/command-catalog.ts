// `commands/list` 的契约：某个会话当前可见的命令（只读）。
//
// 与 host 侧的 `Commands` 不同：那是可写注册表（谁能注册命令），这里是「某会话能看见什么」。
//
// 契约归属：本仓自造 —— 上游没有这个服务面：`ctx.commands` 的 `list(agent: Agent)` 是**同步、按 agent**
// 的，按**会话**取命令要我们自己把会话解析成 agent；这一面是组合层（host 直连 / remote / 假实现）的端口。
import type { CommandDescriptor } from "@deepseek-ai/dsh-commands/types";
import type { SessionId } from "@morlay/dsh-session/endpoint";
import { Injectable } from "@morlay/zephyr";

/** 命令目录：某个会话当前可见的命令。实现由组合层提供（host 直连、走 remote、或测试里的假实现）。 */
@Injectable()
export abstract class CommandCatalog {
  /** 拉一个会话可见的命令（实现方可缓存）。 */
  abstract list(sessionId: SessionId): Promise<readonly CommandDescriptor[]>;
}
