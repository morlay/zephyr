// 会话数据面（`ctx.sessionData`）：上游 0.2.3 把「造会话」拆出来的那一格。
//
// 契约是生成物 `SessionData`（键 `sessionData`）；实现是上游 `session-data-persisted` 的插件类
// （`AgentLoopService` 的 `static inject` 里就有这个键，缺它整条循环装不起来）。
import SessionDataService from "@deepseek-ai/dsh-session-data-persisted";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SessionData } from "@morlay/dsh-session/contract";

@Injectable()
export class SessionDataDefault extends fromCordis(SessionData, SessionDataService) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}
