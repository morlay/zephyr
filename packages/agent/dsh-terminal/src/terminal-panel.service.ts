// 侧栏终端后端行：上游 `@deepseek-ai/dsh-terminal-panel`。
//
// 它把终端注册成「Agent 终端长在会话侧栏里」的后端（`ctx.terminals.registerBackend`），并注册
// 系统提示段 `tool:pty-panel` 与用户终端的两个只读工具（`user_terminal_list` / `user_terminal_read`，
// 由 `readUserTerminals` 开关控制，默认开）。上游 `inject` 的五个名字按名字交进 `mount` 的 deps，
// 装配器据此排依赖边：`terminals`（注册表行）/ `terminalController`（`@morlay/dsh-shell` 的终端行）
// / `sandboxPolicy`（沙箱策略）/ `tools` / `systemPrompt`。
//
// `terminalController` 这一面在本仓由 `@morlay/dsh-shell` 的 `TerminalDefault` 行发布：那一行的令牌是
// **端点契约** `TerminalEndpoint`（`fromCordis` 的第一参），而上游 `TerminalController` 自己的服务名
// `terminalController` 只是它 `super(ctx, 'terminalController', …)` 发布在 cordis store 上的名字
// （见 `dsh-shell/src/server/terminal.service.ts`）。`TerminalController` 契约在本仓没有独立提供者行，
// 所以这一格注入端点契约：拿到的实例就是上游 `TerminalController`，再按上游的注入名交进 deps。
//
// 配置走上游 schema 默认值；`defaultConfig` 只补上游 terminal-bundle 在 cordis.patch.yml 里给的平台值
// （Windows 上优先 `pwsh` / `powershell`）。
import * as TerminalPanelPlugin from "@deepseek-ai/dsh-terminal-panel";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SystemPrompt, Tools } from "@morlay/dsh-agent/contract";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";
import { TerminalEndpoint } from "@morlay/dsh-shell/endpoint";
import { Terminals } from "@morlay/dsh-terminal/contract";

/** 侧栏终端后端行。 */
@Injectable()
export class TerminalPanelDefault extends fromCordis(TerminalPanelPlugin) {
  /** 上游 terminal-bundle 的 patch 值：Windows 上优先 pwsh / powershell，其它平台交给执行环境默认 shell。 */
  static readonly defaultConfig = {
    preferredShells: process.platform === "win32" ? ["pwsh", "powershell"] : [],
  };

  private readonly terminals = inject(Terminals);

  private readonly terminalController = inject(TerminalEndpoint);

  private readonly sandboxPolicy = inject(SandboxPolicy);

  private readonly tools = inject(Tools);

  private readonly systemPrompt = inject(SystemPrompt);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      terminals: this.terminals,
      terminalController: this.terminalController,
      sandboxPolicy: this.sandboxPolicy,
      tools: this.tools,
      systemPrompt: this.systemPrompt,
    });
  }
}
