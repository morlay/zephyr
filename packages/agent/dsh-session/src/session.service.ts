// 默认实现：上游 `SessionStore` 服务类（`@deepseek-ai/dsh-session-store`）经 `fromCordis` 接管到契约令牌上。
//
// **`@deepseek-ai/dsh-session` 只是定义包**（它自己写着「provides no service」）：`ctx.sessions` 的实现在
// `dsh-session-store`，那一份才是本行要装的上游行。
import SessionStoreService from "@deepseek-ai/dsh-session-store";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Sessions } from "@morlay/dsh-session/contract";

@Injectable()
export class SessionStoreDefault extends fromCordis(Sessions, SessionStoreService) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}
