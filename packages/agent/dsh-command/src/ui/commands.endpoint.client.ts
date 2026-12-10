// `CommandsEndpoint` 的**客户端形态**：只消费、不实现。
//
// 两个方法都**显式转发**（不用 `@RemoteClientDecorator()` 的生成转发）：wire 名逐字对齐上游 `scope.wire`
// （`agentId` / `line` / `submittedAttachments`，见 `command-endpoint-wire.spec.ts` 与
// `command-palette.store.spec.ts` 的断言），而显式转发不依赖 `$mount` 是否已完成 —— `CommandRunner`
// 在 `$mount` 之前就可能被调。
//
// **为什么不交给生成器**：生成器目前只有两个产物位——契约面（`contract/*.contract.ts`）与端点面
// （`endpoint/*.endpoint.ts`），没有 `*.endpoint.client.ts`。全仓 10 个客户端形态端点（`dsh-agent` /
// `dsh-shell` / `dsh-permission` / `dsh-workspace` … 的 `src/ui/*.endpoint.client.ts`）都是手写。
// 所以这一份留在 `ui/`（浏览器半的约定位置），**不搬 `endpoint/_internal/`**：端点面是两端共用的契约面
// （`server/commands.endpoint.ts` 也引它），把带 `inject(RemoteClient)` 的浏览器类转出到那里，宿主半引一次
// 端点面就把 client 依赖拖进宿主构建图。
//
// 消费方：上游 `ui-commands` / `ui-plan` / 会话面读的是 `ctx.remote.commands`——那是**按 namespace 的**面，
// 由装载行按契约上的 `loadTypertRemote`（`@deepseek-ai/dsh-commands/remote`）挂出来。
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。手写那一步的参数（尤其 `package`，
// 上游 registry 的**去重键**）被各域各抄一份时，同一个包的两组就撞 `typert: Remote package "X" is already registered`。
//
// `remote` 字段在这里显式声明：契约类**不**继承 `RemoteClientBase`（那个基类带 `inject(RemoteClient)`，
// 而契约被宿主侧共用，宿主没有这个服务）。
import type {
  CommandDescriptor,
  CommandExecution,
  CommandSubmitAttachment,
} from "@deepseek-ai/dsh-commands/types";

import type { SessionId } from "@morlay/dsh-session/endpoint";
import { CommandsEndpoint } from "@morlay/dsh-command/endpoint";
import { groupNameOf, remoteClientOf } from "@morlay/zephyr-app/contract";

import { commandExecuteOf, commandListOf } from "./command-wire.ts";

/** `commands` 组的客户端契约实例。 */
export class CommandEndpointClient extends remoteClientOf(CommandsEndpoint) {
  /** 转发目标：`remote.invoke`（wire 的命名参数由本次调用的 `args` 决定）。 */
  /**
   * 列目录：wire 是 `{ agentId }`（一个命名参数——上游 `scope.wire` 就叫这个名字，
   * 值是本仓的会话 id：宿主按它解析 agent）。
   * @param sessionId - 目标会话。
   * @returns 目录（未知会话给空数组）。
   */
  override async list(sessionId: SessionId): Promise<readonly CommandDescriptor[]> {
    return commandListOf(await this.invoke("list", { agentId: sessionId }));
  }

  /**
   * 执行一条命令：wire 是 `{ agentId, line, submittedAttachments }`（三个扁平字段，名从契约的
   * `@RemoteMethod({ parameters })` 来——它逐字对齐上游 `scope.wire`）。
   * @param sessionId - 目标会话。
   * @param line - 整行（`/plan off`）。
   * @param submittedAttachments - 随命令提交的附件（本装配不消费，仍按协议传）。
   * @returns 注册表给出的执行结果。
   */
  override async execute(
    sessionId: SessionId,
    line: string,
    submittedAttachments: readonly CommandSubmitAttachment[],
  ): Promise<CommandExecution> {
    return commandExecuteOf(
      await this.invoke("execute", {
        agentId: sessionId,
        line,
        submittedAttachments,
      }),
    );
  }

  /**
   * 一次 unary 调用：端点名由组名（契约上的 `@RemoteGroup`）与方法名拼出，不另写字符串表。
   * @param method - 方法名。
   * @param args - wire 的命名参数。
   * @returns 宿主给的原样值。
   */
  private async invoke(method: string, args: Readonly<Record<string, unknown>>): Promise<unknown> {
    return await this.transport.invoke(`${groupNameOf(this.constructor)}/${method}`, { args });
  }
}
