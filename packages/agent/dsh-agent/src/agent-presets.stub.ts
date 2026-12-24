// 部署级 **agent preset roster** 的最小实现：让 0.2.3 的会话创建认得 `ptc` 这份预设。
//
// 上游 `session-controller` 的 `assertPresetApplicable` 只有在 `ctx.get('agentPresets') === undefined`
// 且请求里带了 `agentPreset` 时才抛 `agent-preset/conflict`（"the deployment composes no agent preset
// roster…"）——浏览器半创建会话总会带这份 id（`DEFAULT_PRESET`），于是部署必须有一个 roster。
//
// 本部署的装配是**固定的一份行清单**，没有多 preset 选择面（见 `@morlay/session-mode` 的同名投影），
// 所以这里只登记那一个 id：不装上游 `agent-preset-registry`（它整套靠 `loader` 按 preset 装载
// cordis 条目，我们没有 Loader 那一层）。
//
// **这一行 extends 契约**（`@Injectable({ name: "agentPresets" })` 的 `AgentPresets`）：同令牌、同名，
// 所以 `inject(AgentPresets)` 与上游按名读的 `ctx.get('agentPresets')` 拿到的是同一个实例；
// 上游有的一条不缺——读不出来的那几条（组成文档 / 注册 / 重装）显式抛，见各方法。
import { AgentPresets } from "@morlay/dsh-agent/contract";
import { Injectable } from "@morlay/zephyr";

/** 本部署唯一的 preset id（与 `@morlay/session-mode` 的 `DEFAULT_PRESET` 一致）。 */
export const DEPLOYMENT_PRESET_ID = "ptc";

/** 一个 preset 的元数据（上游 `AgentPreset` 的读取面；类型从契约派生，不手抄第二份）。 */
type Preset = Awaited<ReturnType<AgentPresets["resolve"]>>;

/** 本部署的 roster：一份固定行清单，只有一个 preset。 */
const DEPLOYMENT_PRESETS: readonly Preset[] = [
  {
    id: DEPLOYMENT_PRESET_ID,
    name: "PTC",
    description: "本部署固定的一份行清单",
  },
];

/**
 * 最小 agent preset roster。
 *
 * 服务名就是上游名 `agentPresets`：`session-controller` 的冲突判定按它是否存在，浏览器 roster 面按它列行。
 */
@Injectable()
export class AgentPresetsStub extends AgentPresets {
  /**
   * roster 的部署级配置（上游 `AgentPresetRegistry` 的 `Config`）。
   *
   * `selectedDefault` 是上游的设置面读口（用户在设置里选过的默认 preset）：本部署没有那一层，所以它恒回
   * 部署那一个 id——写它没有意义，这里也不提供写口。
   */
  readonly config: AgentPresets["config"] = {
    default: DEPLOYMENT_PRESET_ID,
    selectedDefault: { get: () => DEPLOYMENT_PRESET_ID },
  };

  /** 后续新建会话的默认 preset。 */
  readonly defaultId: string | undefined = DEPLOYMENT_PRESET_ID;

  /**
   * 列出现有 preset（本部署只有一个）。
   * @returns roster 行（`AgentPreset` 面：没有 `isDefault`，那一列是 wire 上算的）。
   */
  async list(): Promise<Preset[]> {
    return [...DEPLOYMENT_PRESETS];
  }

  /**
   * 浏览器 roster 面读的那份（remote 方法 `agentPresets/list`）：行上多一个 `isDefault`。
   * @returns roster。
   */
  async remoteExportList(): ReturnType<AgentPresets["remoteExportList"]> {
    // 与上游同一口径：`isDefault` 按「是不是当前默认那一份」算，不另存一份会漂的状态。
    return {
      presets: DEPLOYMENT_PRESETS.map((preset) => ({
        ...preset,
        isDefault: preset.id === this.defaultId,
      })),
    };
  }

  /**
   * 按 preset 作用域解析一个服务（上游 `agentPresets` 契约的成员）。
   *
   * 本部署只有一份固定行清单，没有 per-preset 的作用域；上游 `skills/list` 等消费方按契约调用它，
   * 这里明确回答「没有作用域覆盖」——返回 `undefined` 即表示用装配全局的那一份。
   * @returns 永远 `undefined`。
   */
  serviceFor(): undefined {
    return undefined;
  }

  /**
   * 某个会话跑的 preset（会话 header 里记的那一份，缺省是本部署的那一个）。
   * @param session - 目标会话。
   * @returns preset id。
   */
  presetForSession(session: { readonly header?: { readonly agentPreset?: string } }): string {
    return session.header?.agentPreset ?? DEPLOYMENT_PRESET_ID;
  }

  /**
   * 解析一个 preset id。本部署不按 preset 换行清单，只校验 id。
   * @param id - preset id（缺省取默认）。
   * @returns roster 行。
   * @throws Error id 不在 roster 里。
   */
  async resolve(id: string = DEPLOYMENT_PRESET_ID): Promise<Preset> {
    const found = DEPLOYMENT_PRESETS.find((preset) => preset.id === id);
    if (found === undefined) throw new Error(`未知的 agent preset：${id}`);
    return found;
  }

  /**
   * 读一个 preset 的组成（entry-list YAML）。
   *
   * **本部署没有这条数据**：上游 `readDocument` 读的是 Loader 里那份声明（`PresetDefinition.plugins`），
   * 而本部署的 preset 是一份固定的行清单（`provideAgent()` 的清单），代码里没有 declarative 组成。
   * 所以这条显式抛，不编一份假的 YAML 回去。
   * @param agentPreset - preset id。
   * @returns 永不返回。
   * @throws Error 恒抛：本部署没有声明式组成。
   */
  async readDocument(agentPreset: string): ReturnType<AgentPresets["readDocument"]> {
    // 先校验 id：不认识的 id 与「认识的 id 但没有文档」是两件事，错误要分开。
    this.requireKnown(agentPreset);
    throw new Error(
      "agentPresets/read：本部署的 preset（" +
        agentPreset +
        "）是一份固定的行清单（`provideAgent()` 的装配），没有 entry-list 组成文档——" +
        "上游这一条读的是 Loader 里声明的 `plugins`，本仓没有 Loader / 注册表承载者。" +
        "要接通它，得把 `@deepseek-ai/dsh-agent-preset-registry` 装成一行（它带 declarative preset 的装载链）。",
    );
  }

  /**
   * 把一个 preset 装到某条 agent 链上。本部署的行清单是**固定装配**，没有按 preset 追加的条目，
   * 所以这里只把 id 记下来并原样返回（`session-controller` 只 `await` 它、不用返回值）。
   * @param _ctx - 目标 agent 链的 ctx。
   * @param id - preset id（缺省取默认）。
   * @returns 那一个 preset。
   */
  async mount(_ctx: Parameters<AgentPresets["mount"]>[0], id?: string): Promise<Preset> {
    return await this.resolve(id);
  }

  /**
   * 切换某个 agent 的 preset。本部署只有一份行清单，切换没有意义。
   * @param _agent - 目标 agent。
   * @param id - 目标 preset id。
   * @returns 不会返回：本部署不支持切换。
   * @throws Error 恒抛：本部署不支持切换。
   */
  async select(_agent: Parameters<AgentPresets["select"]>[0], id: string): Promise<string> {
    throw new Error(`本部署不支持切换 agent preset（请求的是 ${id}）`);
  }

  /**
   * 某条链当前挂的 preset id（上游子代理派生时读它继承父链的 preset）。
   * @param _ctx - 目标 ctx。
   * @returns 本部署唯一的那一个 id。
   */
  composedPreset(_ctx: Parameters<AgentPresets["composedPreset"]>[0]): string | undefined {
    return DEPLOYMENT_PRESET_ID;
  }

  /**
   * 浏览器 roster 面读的「这个 agent 组成哪份 preset」（remote 方法 `agentPresets/composed`）。
   *
   * 与上游同一口径：取链上下文的 `composedPreset`，空则答 `null`（wire 的「没有」是 `null`，不是 `undefined`）。
   * @param agent - 目标 agent。
   * @returns preset id。
   */
  async remoteComposedPreset(agent: Parameters<AgentPresets["remoteComposedPreset"]>[0]) {
    return this.composedPreset(agent.ctx) ?? null;
  }

  /**
   * 浏览器 roster 面读的「这个会话记的那份 preset 的展示元数据」（remote 方法 `agentPresets/label`）。
   *
   * 与上游同一口径：先按 `presetForSession` 取 id，再回 roster 里查那一行，取它发布的 name / description；
   * 查不到定义就答 `null`（wire 的「没有」）。
   * @param agent - 目标 agent。
   * @returns 那份 preset 的展示元数据，或 `null`。
   */
  remoteLabel(
    agent: Parameters<AgentPresets["remoteLabel"]>[0],
  ): ReturnType<AgentPresets["remoteLabel"]> {
    const id = this.presetForSession(agent.session);
    const preset = DEPLOYMENT_PRESETS.find((row) => row.id === id);
    if (preset === undefined) return null;
    return {
      id: preset.id,
      ...(preset.name === undefined ? {} : { name: preset.name }),
      ...(preset.description === undefined ? {} : { description: preset.description }),
    };
  }

  /**
   * 子链继承哪份 preset（上游 `applyChildComposition` 用）。
   * @param _ctx - 子链 ctx。
   * @param _parent - 父链 ctx。
   * @returns 继承到的 preset id。
   */
  composeFrom(
    _ctx: Parameters<AgentPresets["composeFrom"]>[0],
    _parent: Parameters<AgentPresets["composeFrom"]>[1],
  ): string | undefined {
    return DEPLOYMENT_PRESET_ID;
  }

  /**
   * 取一个 preset 的作用域键（`skill-catalog` 用它隔离各 preset 的目录）。
   * @param _id - preset id（缺省取默认）。
   * @returns 作用域句柄：`key` 是键、`[Symbol.asyncDispose]` 是释放。
   */
  async acquireScope(_id?: string): Promise<{ key: object } & AsyncDisposable> {
    return {
      key: {},
      [Symbol.asyncDispose]: async () => {},
    };
  }

  /**
   * 注册一份 preset 声明（上游按 Loader 的 entry-list 装行）。
   * @param _definition - 要注册的声明。
   * @returns 永不返回。
   * @throws Error 恒抛：本部署没有注册表（行清单是装配期固定的）。
   */
  async register(
    _definition: Parameters<AgentPresets["register"]>[0],
  ): ReturnType<AgentPresets["register"]> {
    throw new Error(
      "agentPresets/register：本部署的 preset roster 是装配期固定的一份行清单，没有上游注册表——" +
        "要按声明装 preset 行，得装 `@deepseek-ai/dsh-agent-preset-registry`（它靠 Loader）。",
    );
  }

  /**
   * 重装一个 preset 的行（上游 `recompose` 会用新的组成重建挂载）。
   * @param _ctx - 目标 ctx。
   * @param id - 目标 preset。
   * @returns 永不返回。
   * @throws Error 恒抛：本部署没有按 preset 重装这条链（也没有 Loader）。
   */
  async recompose(_ctx: Parameters<AgentPresets["recompose"]>[0], id: string): Promise<Preset> {
    throw new Error(
      `agentPresets/recompose：本部署的 preset（${id}）是装配期固定的一份行清单，没有可重装的组成——` +
        "要按 preset 重建行，得装 `@deepseek-ai/dsh-agent-preset-registry`。",
    );
  }

  /**
   * 当前挂载的组成清单（各 preset 的行）。
   * @returns 一份「读不出组成行」的条目：本部署没有 Loader 树，`broken` 就是那个理由。
   */
  async compositionInventory(): ReturnType<AgentPresets["compositionInventory"]> {
    return DEPLOYMENT_PRESETS.map((preset) => ({
      id: preset.id,
      isDefault: preset.id === this.defaultId,
      ...(preset.name === undefined ? {} : { name: preset.name }),
      broken:
        "本部署的 preset 是一份固定的行清单（`provideAgent()` 的装配），没有可读的组成行（没有 Loader 树）",
      rows: [],
    }));
  }

  /**
   * 保留下来的组成修订（上游按 generation 记）。
   * @returns 空清单：本部署没有 Loader 树，也就没有保留的修订。
   */
  inspectCompositions(): ReturnType<AgentPresets["inspectCompositions"]> {
    return [];
  }

  /**
   * 认出 id（不认识的 id 与「认识但没有这份数据」是两种错误，调用方要分开抛）。
   * @param id - preset id。
   * @throws Error id 不在 roster 里时抛。
   */
  private requireKnown(id: string): void {
    if (!DEPLOYMENT_PRESETS.some((preset) => preset.id === id)) {
      throw new Error(`未知的 agent preset：${id}`);
    }
  }
}
