// 终端注册表行：上游 `@deepseek-ai/dsh-terminal` 的 `TerminalSessionService`（持久 PTY 注册表，服务名 `terminals`）。
//
// 这一行发布的是上游自己的服务名（构造里 `super(ctx, 'terminals')`）；契约面取生成的 `Terminals`
// （`@Injectable({ name: "terminals" })`），所以后面 `terminal-panel` / `tool-terminal` 两行注入的是同一份实例。
// 真正的终端后端由下一条 `terminal-panel` 行 `registerBackend` 注册进来。
import { TerminalSessionService } from "@deepseek-ai/dsh-terminal";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Terminals } from "@morlay/dsh-terminal/contract";

/** 终端注册表行（上游 `terminals` 服务）。 */
@Injectable()
export class TerminalRegistryDefault extends fromCordis(Terminals, TerminalSessionService) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}
