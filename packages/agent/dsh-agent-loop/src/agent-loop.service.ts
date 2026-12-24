// agent loop：上游 `AgentLoopService` 经 `fromCordis` 接管。
import { AgentLoop as AgentLoopService } from "@deepseek-ai/dsh-agent-loop";
import { SettingDeclaration as Setting, settingRow } from "@morlay/dsh-setting";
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

/** 注册表上那三条创建入口（包装面就是它们）。 */
type AgentCreationEntries = Pick<Agents, "create" | "createFromData" | "resume">;

/**
 * 注册表上那三条入口的**原始实现**（就地包装要能重装而不叠层）。
 *
 * 为什么挂在注册表上、而不是留在行实例里：HMR 重启会把这一行重新 `onInit` 一次，而注册表实例是别人的、
 * 上一轮的包装还在它上面。叠第二层就是同一个 agent 装两遍行（同名注册重复）。记号随实例走：实例换了就重新取。
 */
const kOriginalEntries = Symbol("dsh-agent-loop.originalCreationEntries");

/**
 * 取注册表上三条入口的原始实现：第一次就地记下，之后每次重装都从它重新组合。
 * @param agents - 上游注册表（`ctx.agents`）。
 * @returns 三条入口的原始实现（已绑好 `agents`）。
 */
function originalEntriesOf(agents: AgentCreationEntries): AgentCreationEntries {
  const recorded: unknown = Reflect.get(agents, kOriginalEntries);
  if (isAgentCreationEntries(recorded)) return recorded;
  const originals: AgentCreationEntries = {
    create: agents.create.bind(agents),
    createFromData: agents.createFromData.bind(agents),
    resume: agents.resume.bind(agents),
  };
  Reflect.set(agents, kOriginalEntries, originals);
  return originals;
}

/**
 * 判一个值是不是三条入口的原始实现（只判那三个方法位在不在）。
 * @param value - 待判的值。
 * @returns 能不能当 {@link AgentCreationEntries} 用。
 */
function isAgentCreationEntries(value: unknown): value is AgentCreationEntries {
  if (typeof value !== "object" || value === null) return false;
  return ["create", "createFromData", "resume"].every(
    (name) => typeof Reflect.get(value, name) === "function",
  );
}
/** 上游 `AgentSetup`：`(agentCtx, agent) => commit | void`（从注册表的创建入口派生，不另引一份上游类型）。 */
type AgentSetup = NonNullable<NonNullable<Parameters<Agents["create"]>[0]>["setup"]>;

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
  if (!isInstallContext(ctx))
    throw new TypeError("[agent-loop] agentCtx 不是 cordis ctx：装 per-agent 行失败");
  return ctx;
}

/**
 * 判一个值能不能当 `ScopedRows.install` 的 ctx 用（类型从那个方法派生：不另抄一份 `Context`）。
 * @param value - 待判的值。
 * @returns 是不是 install 收的 ctx。
 */
function isInstallContext(value: object): value is Context {
  return (
    typeof Reflect.get(value, "effect") === "function" &&
    typeof Reflect.get(value, "get") === "function"
  );
}

// `agent-loop` 命名空间（设置页「Agent 循环」卡片：`maxParallelToolCalls`）由 `@Setting` 声明：
// 持久化值作运行期 config，schema 进设置注册表。
@Injectable()
@Setting({ ns: "agent-loop", config: AgentLoopService.Config })
export class AgentLoopDefault extends settingRow(
  fromCordis(AgentLoop, AgentLoopService, {
    deps: { agents: Agents, sessions: Sessions, llm: Llm, sessionProjections: SessionProjections },
  }),
) {
  tools = inject(Tools);
  systemPrompt = inject(SystemPrompt);
  /** per-agent 装配的装行能力：声明了 scope 的行（`@AgentScoped()`）由它在每个 agent 的 scope 里装。 */
  private readonly scopedRows = inject(AgentScopedRows);
  override async onInit(ctx: Context): Promise<void> {
    // `tools` / `systemPrompt` **不进 deps**：它们是真正的 cordis 服务（在 store 里），
    // 而 `deps` 会一路继承到 `agent.ctx`——上游 `file-reference-local` 用
    // `agent.ctx.inject(['systemPrompt','tools'], …)` 注册 per-agent 段落，一旦这两个名字走了
    // deps 短路，回调里拿到的是**我们的契约实例**，调用方 ctx 变成行 ctx（没有 scope 标记），
    // 段落于是掉进 global 层，第二个 agent 再注册同名段落就撞。
    // `settingRow` 的 onInit：读持久化的 `agent-loop` 配置 → mount → 注册 schema。
    await super.onInit(ctx);
    this.installAgentRowsOnCreate(ctx, this.agents);
  }
  /**
   * 把 per-agent 装配链到**每条** agent 创建入口上。
   *
   * 为什么包注册表（`ctx.agents`）而不是循环：上游 0.2.3-alpha.4 起 `AgentLoop.createAgent` /
   * `resume` / `createFromData` 收成 private，对外入口只剩注册表（`ctx.agents`）；
   * `agents.setFactory` 又是独占的（重复注册直接抛 `an agent factory is already registered`），
   * `setup` 由各调用方（`api/session-controller`、`session/fork`）传进来——我们唯一的缝就是注册表的
   * 这三个方法本身。手法是就地包装（不改 vendor）。
   *
   * 为什么三个都包：新建走 `create`，冷恢复走 `resume`，**fork 走 `createFromData`**
   * （上游 `commands.fork` 把源会话切出的子会话数据直接交给它）。只包前两个时，fork 出来的
   * 会话第一轮就以 `TOOL_REGISTRY_UNAVAILABLE` 结束——这一轮行（PTC 根、skill、job、ask-user…）
   * 一份都没装上，而 agent scope 沿链也找不到别的根。
   *
   * 位置：调用方的 `setup` 先跑（它组合的是这个 agent 的权威世界：模型选择、preset 行），我们的行
   * 随后装进**同一个 `agentCtx`**——两边的注册都在 `agent/created` 与第一次装配之前就位，且都落在
   * 这个 agent 的 scope 里。
   * @param ctx - 本行的 ctx（注册表的面还没发布时，按名字等它）。
   * @param agents - 注入到的注册表面（`ctx.agents`）：三条创建入口都在它上面。
   */
  private installAgentRowsOnCreate(ctx: Context, agents: Agents): void {
    if (isAgentCreationEntries(agents)) {
      this.wrapCreationEntries(agents);
      return;
    }
    // 注册表的面是**它自己 mount 之后**才发布的（适配行的契约面那时才拿到）：HMR 重载时这一行的
    // `onInit` 可能先跑，注入到的是还没有方法位的空壳。等它按名字发布再包装——就地抛的话，
    // 重载一次就把整行装配打死（`session-editor.rewind-closed-loop` 就这么炸过）。
    ctx.inject(["agents"], (scoped) => {
      const published: unknown = Reflect.get(scoped, "agents");
      if (isAgentCreationEntries(published)) this.wrapCreationEntries(published);
    });
  }
  /**
   * 把三条入口就地换成「先跑调用方 setup，再装 per-agent 行」。
   * @param agents - 注册表的三条创建入口（`ctx.agents` 的那一份）。
   */
  private wrapCreationEntries(agents: AgentCreationEntries): void {
    // 从**原始实现**重新组合：HMR 重启会再跑一次 `onInit`，而注册表上还挂着上一轮的包装。
    const originals = originalEntriesOf(agents);
    agents.create = (options) =>
      originals.create({ ...options, setup: this.withAgentRows(options?.setup) });
    // fork 的唯一入口：子会话的数据已由源会话切好，这里只补这一轮行（不碰数据的来历）。
    agents.createFromData = (data, options) =>
      originals.createFromData(data, { ...options, setup: this.withAgentRows(options?.setup) });
    agents.resume = (options) =>
      originals.resume({ ...options, setup: this.withAgentRows(options.setup) });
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
