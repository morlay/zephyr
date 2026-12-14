// agent 注册表：上游 `AgentRegistry`（cordis 服务）经 `fromCordis` 接管。
//
// 契约用 `SessionId` 品牌，与上游一致——品牌转换在边界（`endpoint/` 收 wire 字符串时）做一次。
import { AgentRegistry } from "@deepseek-ai/dsh-agent";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Agents } from "@morlay/dsh-agent/contract";

@Injectable()
export class AgentDirectoryDefault extends fromCordis(Agents, AgentRegistry) {
  sessionProjections = inject(SessionProjections);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      sessionProjections: this.sessionProjections,
    });
  }
}
