// 终端工具行：上游 `@deepseek-ai/dsh-tool-terminal` 的六个模型面工具（`terminal_open` / `terminal_send`
// / `terminal_read` / `terminal_signal` / `terminal_close` / `terminal_list`）与 `tool:pty` 提示段。
//
// 上游 `inject` 的四个名字按名字交进 `mount` 的 deps：`terminals`（注册表行）/ `tools` / `systemPrompt`
// / `workingDirectory`（`@morlay/dsh-agent` 的工作目录契约）。
import * as ToolTerminalPlugin from "@deepseek-ai/dsh-tool-terminal";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SystemPrompt, Tools, WorkingDirectory } from "@morlay/dsh-agent/contract";
import { Terminals } from "@morlay/dsh-terminal/contract";

/** 终端工具行。 */
@Injectable()
export class TerminalToolDefault extends fromCordis(ToolTerminalPlugin) {
  private readonly terminals = inject(Terminals);

  private readonly tools = inject(Tools);

  private readonly systemPrompt = inject(SystemPrompt);

  private readonly workingDirectory = inject(WorkingDirectory);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      terminals: this.terminals,
      tools: this.tools,
      systemPrompt: this.systemPrompt,
      workingDirectory: this.workingDirectory,
    });
  }
}
