// `agentPresets` 组的**宿主行**：继承 `endpoint/` 的契约类，转发到 `agentPresets` 服务。
//
// 为什么需要这一行：`RemoteGroupsHost` 只认我们自己标了 `@RemoteGroup()` 的宿主实例，上游
// `@deepseek-ai/dsh-agent-preset-registry` 的 registry 在本仓**没装**（它整套靠 Loader 按 preset 装行）。
// 少了这一行，`remote.agentPresets` 挂得出来、`agentPresets/*` 一个 handler 都没有：浏览器（上游
// `ui-session` 的 preset 名单）一调就是 404，装配期完全看不出来。
//
// 承载体是本部署那一行 roster（`@morlay/dsh-agent` 包根的 `AgentPresetsStub`，由 `provideAgent()` 装）：
// 它 `extends AgentPresets`，所以契约令牌上就是它——这里 `inject.optional(AgentPresets)` 拿到的是同一个实例，
// 上游按名读的 `ctx.get('agentPresets')` 也读到它（同一个令牌、同一个名字）。
//
// **取面在第一次调用时做**，不在 `onInit`：这一行装在真机装配里，roster 缺失时装配期抛会让整个应用起不来
// （一个组的 404 不值得白屏），第一次请求时抛才是「替换掉那个 404」的位置。
import type {
  AgentPresetDocument,
  AgentPresetRoster,
  PresetDisplaySource,
} from "@deepseek-ai/dsh-agent-preset-registry/types";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { inject, Injectable, provide, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { AgentPresets, Agents } from "@morlay/dsh-agent/contract";
import { AgentPresetsEndpoint } from "@morlay/dsh-agent/endpoint";

// 回**裸值**：`RemoteResult` 由桥与客户端面各包一层，宿主再包就是双包。失败是抛异常。

/** `agentPresets` 组的宿主实现（五个方法都在契约上：`composed` / `label` / `list` / `read` / `select`）。 */
@RemoteGroup()
@Injectable()
export class AgentPresetsEndpointRow extends AgentPresetsEndpoint implements OnInit {
  /**
   * 本部署的 roster（`@Injectable({ name: "agentPresets" })` 的投影契约）。
   *
   * **optional 是它的真实形态**：这一行必须能在「清单里没有 roster」的拓扑里装起来（那时给一次可读错误），
   * 而不是在装配预检里让整机起不来。
   */
  private readonly presets = inject.optional(AgentPresets);

  /** 会话注册表：`select` 收的是 agent 身份，而 wire 上给的是会话 id（在边界换一次）。 */
  private readonly agents = inject.optional(Agents);

  /** 行 ctx：调用时按上游名兜底取 roster（上游 `session-controller` 读 roster 也是按名字）。 */
  private ctx: Context | undefined;

  /**
   * 记下本行的 ctx。
   * @param ctx - 行 ctx。
   */
  onInit(ctx: Context): void {
    this.ctx = ctx;
  }

  /**
   * 某个会话活着的 agent 最终跑在哪个 preset 下（`agentPresets/composed`）。
   *
   * 上游这个方法就是 `composedPreset(agent.ctx) ?? null`（`remoteComposedPreset`，见
   * `vendor/deepseek-harness/packages/preset/agent-preset-registry/src/index.ts:367`）：本仓的
   * `AgentPresets` 契约上还没有那个 wire 方法的同形成员（最小 roster 的取舍见
   * `packages/agent/.agents/designs/20261113-能力层.md` 的「风险、已知限制与未决问题」7），所以这里落到已有的
   * `composedPreset` 上，语义逐字相同。
   * @param agentId - 会话 id（wire 上是裸字符串，这里铸成品牌身份）。
   * @returns 该 agent 的 preset id；没有 preset 组成它时是 `null`。
   * @throws Error 这个会话没有活着的 agent（读组成要一个已注册的 agent，与 `select` 同一条判定）。
   */
  override async composed(agentId: SessionId): Promise<string | null> {
    const agent = this.agents?.get(SessionId(agentId));
    if (agent === undefined) {
      throw new Error(
        "agentPresets/composed：这个会话没有活着的 agent（`agents.get(" +
          agentId +
          ")` 是 undefined）——读组成要一个已注册的 agent。",
      );
    }
    return this.face().composedPreset(agent.ctx) ?? null;
  }

  /**
   * 本部署提供的 preset 名单。
   * @returns roster（本部署只有一份固定行清单）。
   */
  override async list(): Promise<AgentPresetRoster> {
    return await this.face().remoteExportList();
  }

  /**
   * 某个会话记的那份 preset 的展示元数据（`agentPresets/label`）。
   *
   * 上游这个方法就是 `remoteLabel(agent)`（见
   * `vendor/deepseek-harness/packages/preset/agent-preset-registry/src/index.ts:377`）：按会话记录的 preset id
   * 读那份发布的 name / description，读不到定义答 `null`。wire 上给的是会话 id，agent 由它换（与 `composed`
   * 同一条判定）。
   * @param agentId - 会话 id（wire 上是裸字符串，这里铸成品牌身份）。
   * @returns 那份 preset 的展示元数据；读不出定义时是 `null`。
   * @throws Error 这个会话没有活着的 agent（读展示要一个已注册的 agent，与 `composed` 同一条判定）。
   */
  override async label(agentId: SessionId): Promise<PresetDisplaySource | null> {
    const agent = this.agents?.get(SessionId(agentId));
    if (agent === undefined) {
      throw new Error(
        "agentPresets/label：这个会话没有活着的 agent（`agents.get(" +
          agentId +
          ")` 是 undefined）——读 preset 的展示元数据要一个已注册的 agent。",
      );
    }
    return this.face().remoteLabel(agent);
  }

  /**
   * 一个 preset 声明的组成（entry-list YAML）。
   * @param agentPreset - preset id。
   * @returns 组成文档。
   * @throws Error 本部署的 preset 是固定行清单，没有声明式组成（由 roster 那一行抛）。
   */
  override async read(agentPreset: string): Promise<AgentPresetDocument> {
    return await this.face().readDocument(agentPreset);
  }

  /**
   * 切换某个会话跑的 preset。
   * @param agentId - 会话 id（wire 上是裸字符串，这里铸成品牌身份）。
   * @param agentPreset - 目标 preset。
   * @returns 切换后的 preset id。
   * @throws Error 这个会话没有活着的 agent（切换要一个已注册的 agent）。
   */
  override async select(agentId: SessionId, agentPreset: string): Promise<string> {
    const presets = this.face();
    const agent = this.agents?.get(SessionId(agentId));
    if (agent === undefined) {
      throw new Error(
        "agentPresets/select：这个会话没有活着的 agent（`agents.get(" +
          agentId +
          ")` 是 undefined）——切换 preset 要一个已注册的 agent。",
      );
    }
    return await presets.select(agent, agentPreset);
  }

  /**
   * 取 roster 的实现：先按契约令牌，再按上游名 `agentPresets`。
   * @returns 本部署的 roster。
   * @throws Error 两种取法都没拿到时抛，文案点名该由谁提供。
   */
  private face(): AgentPresets {
    const instance: unknown = this.presets ?? this.ctx?.get("agentPresets", false);
    if (!isAgentPresetsCarrier(instance)) {
      throw new Error(
        "agentPresets：本仓没有发布 agent preset roster——`@morlay/dsh-agent` 的 `AgentPresetsStub`" +
          "（由 `provideAgent()` 装）不在同一份清单里。缺这一行时上游 `session-controller` 的会话创建" +
          "也会因为「没有 roster」而拒绝带 preset 的请求。",
      );
    }
    return instance;
  }
}

/**
 * 判一个值是不是 roster 面（`remoteExportList` / `readDocument` / `select` 可调用）。
 *
 * 按**用到的成员**判而不是 `instanceof`：`ctx.get` 回的是 cordis 的 traceable Proxy，`instanceof` 会失败。
 * @param value - 取到的实例。
 * @returns 是 roster 面时为 `true`。
 */
function isAgentPresetsCarrier(value: unknown): value is AgentPresets {
  if (typeof value !== "object" || value === null) return false;
  return (
    typeof Reflect.get(value, "remoteExportList") === "function" &&
    typeof Reflect.get(value, "readDocument") === "function" &&
    typeof Reflect.get(value, "select") === "function"
  );
}

/**
 * `agentPresets` 组的宿主侧装配：一行（组名、方法与 descriptor 都写在它的 `@RemoteGroup` 上）。
 *
 * 必须排在 `provideAgent()` 之后：roster 那一行（`AgentPresetsStub`）由它装。
 */
export const provideAgentPresetsEndpoint = provide([AgentPresetsEndpointRow]);
