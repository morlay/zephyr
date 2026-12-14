// `provideSetting()` 装配里的 `modelController` 行按上游 `static inject` 读两个**名字**：`llm` 与
// `agentDefaultModel`。这两份面属 agent 域（`@morlay/dsh-agent` 的契约），本包的用例只装设置面，
// 不装那个域——所以这里按上游服务名发布两份最小替身（与 `@morlay/dsh-shell` 的 terminal 用例同一手法：
// 名字与装配面一致，成员只实现被测路径真正读到的那几个）。
//
// `llm` 的替身给出「一个 provider（`ollama`）一条带 reasoning 的模型」：`models/catalog` 用例要能真的
// 列出模型，而只测 settings/credentials 的用例不读它的任何成员。
import type { ProviderEntry } from "@morlay/zephyr";
import { inject, Injectable, rootContextKey, type Context, type OnInit } from "@morlay/zephyr";

/** `llm` 的替身令牌：上游 `buildModelCatalog` 读 `listProviders` / `listModels` / `resolveModelInfo`。 */
@Injectable()
class FakeLlm {}

/** `agentDefaultModel` 的替身令牌：上游只读 `currentSelection()`（目录里的 `default`）。 */
@Injectable()
class FakeAgentDefaultModel {}

/** `llm` 的替身面：一个 provider、一条模型、一条推理档位。 */
const LLM_FACE = {
  /**
   * 各 provider（上游按 `provider.id` 再查模型）。
   * @returns provider 列表。
   */
  listProviders(): readonly { id: string; name: string }[] {
    return [{ id: "ollama", name: "Ollama Cloud" }];
  },

  /**
   * 一个 provider 的可用模型。
   * @returns 模型列表。
   */
  async listModels(): Promise<readonly { id: string; name: string; description?: string }[]> {
    return [{ id: "m1", name: "M1", description: "第一个模型" }];
  },

  /**
   * 一条模型的推理档位（上游把它摊平进目录）。
   * @returns 解析结果。
   */
  async resolveModelInfo(): Promise<{
    reasoning?: { efforts: { id: string; name: string }[]; defaultEffort?: string };
  }> {
    return { reasoning: { efforts: [{ id: "low", name: "Low" }], defaultEffort: "low" } };
  },
};

/** `agentDefaultModel` 的替身面：目录里的 `default` 就是它给的。 */
const DEFAULT_MODEL_FACE = {
  /**
   * 当前默认模型（上游原样拷进目录）。
   * @returns 选中的 provider 与模型。
   */
  currentSelection(): { provider: string; model: string } {
    return { provider: "ollama", model: "m1" };
  },
};

/** 把两份替身**按上游服务名**发布到根 store（`ModelControllerRow` 就是按名字取它们再交进 `mount`）。 */
@Injectable()
class PublishModelFaces implements OnInit {
  private readonly llm = inject(FakeLlm);

  private readonly agentDefaultModel = inject(FakeAgentDefaultModel);

  /**
   * 发布两份面。
   * @param ctx - 行 ctx（根 ctx 才是跨行可见的注册落点）。
   */
  onInit(ctx: Context): void {
    ctx[rootContextKey].provide("llm", this.llm);
    ctx[rootContextKey].provide("agentDefaultModel", this.agentDefaultModel);
  }
}

/**
 * 装 `provideSetting()` 需要的两份 agent 域面的替身（`llm` / `agentDefaultModel`）。
 * @returns 三条 provider 条目：两个替身令牌 + 把它们按名字发布的那个行。
 */
export function modelFacesProviders(): ProviderEntry[] {
  return [
    { provide: FakeLlm, useValue: LLM_FACE },
    { provide: FakeAgentDefaultModel, useValue: DEFAULT_MODEL_FACE },
    PublishModelFaces,
  ];
}
