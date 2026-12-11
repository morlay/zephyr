import { SessionProjectionRegistry } from "@deepseek-ai/dsh-session-projection";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SessionData, SessionProjections } from "@morlay/dsh-session/contract";

@Injectable()
export class SessionProjectionStoreDefault extends fromCordis(
  SessionProjections,
  SessionProjectionRegistry,
) {
  /**
   * 上游 `SessionProjectionRegistry.inject = ['sessionData']`：State Map 归那一行，注册表只把它投影成 view。
   *
   * 为什么用**契约令牌**取、而不是在 `onInit` 里按名字从 store 查：上游那条 `static inject` 不进我们的
   * 注入占位符表，装配器（`orderByDependencies`）看不见这条边——投影行会被提到数据面之前，于是
   * `fromCordis` 的装配期预检报「既没交 deps、也不在 store 里的依赖：sessionData」。声明成字段就把边交给
   * 了装配器：提供者一定先装、`onInit` 时值一定在（真机清单与一堆用例都栽在顺序上）。
   *
   * 交上去的是契约令牌的值，运行期就是上游 `SessionDataService` 实例（`SessionDataDefault` 的适配行发布的
   * 就是它）——上游 `apply` 里读的 `register` / `getStatesFromCache` 都在那个实例上。手法与
   * `AgentLoopDefault.mount(ctx, undefined, { agents, sessions, llm, sessionProjections })` 一致。
   */
  private readonly sessionData = inject(SessionData);

  /**
   * 装上游注册表，并把它声明的 `sessionData` 依赖一并交上去。
   * @param ctx - 本行的 ctx。
   */
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { sessionData: this.sessionData });
  }
}
