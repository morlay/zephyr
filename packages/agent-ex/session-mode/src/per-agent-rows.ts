// 按 agent 装配的那一行：**每个 agent 的 `agentCtx` 各装一份**，事件订阅随之落在那个 agent 的 scope 里。
//
// 为什么必须是独立的行：`agent/request` 的默认模型兜底要按 agent 现算模式——按 agent 装，
// 换模式不需要重装监听，也不会因为根上一条监听而串到别的会话。
// 声明 `@AgentScoped()` 就够了——事件字段绑的是装这一行时用的 ctx，不需要谁把 ctx 显式传进来。
import type { LlmCallConfig } from "@morlay/dsh-agent/contract";
import { AgentEvents, AgentScoped } from "@morlay/dsh-agent/contract";
// `agentOfScope` 在包根（它要上游 `scopeOf` 的运行期值，契约面不引上游值）。
import { agentOfScope } from "@morlay/dsh-agent";
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
// 注入的是**契约**：实现类只该出现在装配清单里（判据 `zephyr-agent/inject-contract`）。
import { SessionMode } from "@morlay/session-mode/contract";

/**
 * 这个 agent 的默认模型兜底：`agent/request` 瀑布上，会话尚无模型事实时按模式配置接管路由。
 *
 * 位置：订阅装在 agent 的 scope 上（per-agent 行），模式在请求时现读——换模式不需要重装监听，
 * 也不会因为根上一条监听而串到别的会话。
 */
@AgentScoped()
@Injectable()
export class ScopedAgentRequest implements OnInit {
  /** 本 agent 的模型请求（瀑布）：字段事件，绑这一行所在的 ctx。 */
  readonly request$: AgentEvents.AgentRequest = new AgentEvents.AgentRequest();

  /** 模式本体：**可选**——只装 `ToolGuidance` 的极简装配没有它，那时不做默认模型兜底。 */
  private readonly modes = inject.optional(SessionMode);

  onInit(ctx: Context): void {
    const agent = agentOfScope(ctx);
    const modes = this.modes;
    if (agent === undefined || modes === undefined) return;
    this.request$.onWaterfall(async (payload, next): Promise<LlmCallConfig> => {
      const resolved = await next();
      if (payload.agent !== agent) return resolved;
      return modes.applyDefaultModel(agent, resolved);
    });
  }
}
