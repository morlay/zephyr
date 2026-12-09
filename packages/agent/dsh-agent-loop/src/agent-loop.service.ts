// agent loop：上游 `AgentLoopService` 经 `fromCordis` 接管。
import AgentLoopService from "@deepseek-ai/dsh-agent-loop";
import { AgentScopedRows } from "@morlay/dsh-agent/contract";
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Llm } from "@morlay/dsh-agent/contract";
import { Sessions } from "@morlay/dsh-session/contract";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { Tools } from "@morlay/dsh-agent/contract";
import { AgentLoop } from "@morlay/dsh-agent-loop/contract";
import { Agents } from "@morlay/dsh-agent/contract";
import { SystemPrompt } from "@morlay/dsh-agent/contract";
/** 上游 `AgentSetup`：`(agentCtx, agent) => commit | void`（从工厂签名派生，不另引一份上游类型）。 */
type AgentSetup = NonNullable<Parameters<AgentLoopService["createAgent"]>[1]["setup"]>;
/**
 * 包装位置：上游实例上这三个方法（`mount()` 的返回值按它们收窄）。
 *
 * 三个都要包：`session/fork` 不走 `createAgent`/`resume`，而是把已有的子会话数据交给
 * `createFromData`（上游 `commands.fork` 直接调它）——漏了它，fork 出来的会话就没有这一轮行。
 */
type AgentFactories = Pick<AgentLoopService, "createAgent" | "createFromData" | "resume">;

/**
 * 判 `mount()` 的返回值上有 `createAgent` / `createFromData` / `resume` 三个方法位。
 * @param host - 按方法表判过的上游实例。
 * @returns 能不能当 {@link AgentFactories} 用。
 */
function hasAgentFactories(host: Record<string, unknown>): host is AgentFactories & Record<string, unknown> {
  return (
    isCallable(host["createAgent"]) && isCallable(host["createFromData"]) && isCallable(host["resume"])
  );
}
/**
 * 判一个值可调用（`typeof === "function"` 的收窄：`Function` 交不出调用签名）。
 * @param value - 待判的值。
 * @returns 是不是可调用。
 */
function isCallable(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

/**
 * 判 `mount()` 的返回值是不是「方法表」（上游实例：按名字读写成员）。
 * @param value - `mount()` 的返回值。
 * @returns 能不能按名字读写成员。
 */
function isMethodHost(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 上游 agent ctx → `ScopedRows.install` 收的那型 ctx。
 *
 * 两边运行期是**同一颗 cordis ctx**（本仓 `Context` 只补了成员声明）；判一次 cordis 的读面在不在
 * （`effect` / `get`），判不过说明装配给的不是 ctx，当场说清。
 * @param ctx - 上游 `AgentSetup` 给的 agent ctx。
 * @returns 同一个 ctx，按本仓那型。
 * @throws 它答不出 cordis 的读面时。
 */
function installContextOf(ctx: object): Context {
  if (!isInstallContext(ctx)) throw new TypeError("[agent-loop] agentCtx 不是 cordis ctx：装 per-agent 行失败");
  return ctx;
}

/**
 * 判一个值能不能当 `ScopedRows.install` 的 ctx 用（类型从那个方法派生：不另抄一份 `Context`）。
 * @param value - 待判的值。
 * @returns 是不是 install 收的 ctx。
 */
function isInstallContext(value: object): value is Context {
  return typeof Reflect.get(value, "effect") === "function" && typeof Reflect.get(value, "get") === "function";
}

@Injectable()
export class AgentLoopDefault extends fromCordis(AgentLoop, AgentLoopService) {
  agents = inject(Agents);
  sessions = inject(Sessions);
  llm = inject(Llm);
  tools = inject(Tools);
  systemPrompt = inject(SystemPrompt);
  sessionProjections = inject(SessionProjections);
  /** per-agent 装配的装行能力：声明了 scope 的行（`@AgentScoped()`）由它在每个 agent 的 scope 里装。 */
  private readonly scopedRows = inject(AgentScopedRows);
  override async onInit(ctx: Context): Promise<void> {
    // `tools` / `systemPrompt` **不进 deps**：它们是真正的 cordis 服务（在 store 里），
    // 而 `deps` 会一路继承到 `agent.ctx`——上游 `file-reference-local` 用
    // `agent.ctx.inject(['systemPrompt','tools'], …)` 注册 per-agent 段落，一旦这两个名字走了
    // deps 短路，回调里拿到的是**我们的契约实例**，调用方 ctx 变成行 ctx（没有 scope 标记），
    // 段落于是掉进 global 层，第二个 agent 再注册同名段落就撞。
    const mounted = await this.mount(ctx, undefined, {
      agents: this.agents,
      sessions: this.sessions,
      llm: this.llm,
      sessionProjections: this.sessionProjections,
    });
    this.installAgentRowsOnCreate(mounted);
  }
  /**
   * 把 per-agent 装配链到上游的**每条** agent 创建入口上。
   *
   * 为什么包 `kFace` 上的方法：上游 `agents.setFactory` 是独占的（重复注册直接抛
   * `an agent factory is already registered`），`setup` 又由各调用方（`api/session-controller`、
   * `session/fork`）传进来——我们唯一的缝就是这个 factory 实例本身。手法与
   * `ApiSessionControllerHost.attachWorkspaceOnCreate` 相同：就地包装，不改 vendor。
   *
   * 为什么三个都包：新建走 `createAgent`，冷恢复走 `resume`，**fork 走 `createFromData`**
   * （上游 `commands.fork` 把源会话切出的子会话数据直接交给它）。只包前两个时，fork 出来的
   * 会话第一轮就以 `TOOL_REGISTRY_UNAVAILABLE` 结束——这一轮行（PTC 根、skill、job、ask-user…）
   * 一份都没装上，而 agent scope 沿链也找不到别的根。
   *
   * 位置：调用方的 `setup` 先跑（它组合的是这个 agent 的权威世界：模型选择、preset 行），我们的行
   * 随后装进**同一个 `agentCtx`**——两边的注册都在 `agent/created` 与第一次装配之前就位，且都落在
   * 这个 agent 的 scope 里。
   */
  private installAgentRowsOnCreate(mounted: unknown): void {
    // 上游实例按**方法位**判（`mount()` 的返回值是 `unknown`：判不过就什么都不包，不猜形状）。
    if (!isMethodHost(mounted) || !hasAgentFactories(mounted)) return;
    const createAgent = mounted.createAgent.bind(mounted);
    const createFromData = mounted.createFromData.bind(mounted);
    const resume = mounted.resume.bind(mounted);
    mounted.createAgent = (ownerCtx, options) =>
      createAgent(ownerCtx, { ...options, setup: this.withAgentRows(options.setup) });
    // fork 的唯一入口：子会话的数据已由源会话切好，这里只补这一轮行（不碰数据的来历）。
    mounted.createFromData = (ownerCtx, data, options) =>
      createFromData(ownerCtx, data, { ...options, setup: this.withAgentRows(options.setup) });
    mounted.resume = (ownerCtx, options) =>
      resume(ownerCtx, { ...options, setup: this.withAgentRows(options.setup) });
  }
  /**
   * 把「装行」接到调用方的 `setup` 之后。
   * @param setup - 调用方的 setup（可能没有）。
   * @returns 组合后的 setup（commit 原样交回上游）。
   */
  private withAgentRows(setup: AgentSetup | undefined): AgentSetup {
    return async (agentCtx, agent) => {
      const commit = await setup?.(agentCtx, agent);
      // 边界收窄一次：上游给的是 cordis ctx，`ScopedRows.install` 收的是本仓 `Context`
      // （运行期同一个对象，本仓那份只补了成员声明）。判过 cordis 的读面再交出去。
      await this.scopedRows.install(installContextOf(agentCtx));
      return commit;
    };
  }
}