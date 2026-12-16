// 用户提问：上游 `UserQuestions` 经 `fromCordis` 接管。
//
// 上游服务用 `ctx.get('agents')` 做「调用方是不是注册表里的 exact live agent」这一判断（`assertLiveRoot`），
// 而它自己不声明 `agents` 注入——所以 `agents` 必须由我们随 mount 放进行作用域，
// 否则 `ctx.get('agents')` 是 `undefined`，每一次 `ask` / `answer` / `attachWait` 都按 `CALLER_NOT_LIVE` 拒绝。
//
// **不覆盖 `ask`**：上游的 `ask` 在自己那条 Agent-scoped waterfall 上派发，本仓的应答者是 `RemoteEventsSource`
// 挂的监听器（带 `scopeTarget` 的 carrier），收得到——`ask-user.spec.ts` 的三条拓扑（有应答者 / 没应答者 /
// 有转发事件源但没客户端）钉住。旧版覆盖它是为了绕开上游 `api-remotes` 把队列 `push` 返回值当「源还在不在」
// 的降级，那个源本仓已重写成自己的队列（见 `packages/zephyr/zephyr-app/src/remote-events.service.ts` 的头注）。
// 0.3.0-rc.3 起再覆盖会丢行为：阻塞超时（`timeoutMs` → `watchTimeout` / `holdTimeout`）查的是上游实例的 deadline 表，
// 覆盖 `ask` 造出来的句柄它不认识，前端的倒计时与自动拒绝都会静默失效。
import { UserQuestionService as UserQuestionServiceUpstream } from "@deepseek-ai/dsh-user-questions";
import { Agents } from "@morlay/dsh-agent/contract";
import { Sessions } from "@morlay/dsh-session/contract";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { UserQuestions } from "@morlay/dsh-permission/contract";

@Injectable()
export class UserQuestionQueueDefault extends fromCordis(
  UserQuestions,
  UserQuestionServiceUpstream,
) {
  private readonly sessions = inject(Sessions);

  private readonly agents = inject(Agents);

  override async onInit(ctx: Context): Promise<void> {
    // 契约面就是 `mount` 的返回值（适配行把它作为上游实例交回来），注入方拿到的也是它。
    await this.mount(ctx, undefined, {
      sessions: this.sessions,
      agents: this.agents,
    });
  }
}
