// `models` 组的**宿主面**：`ModelsEndpointRow` 继承 `endpoint/` 的契约类，把 `models/*` 转发到上游
// `ModelController`；而 `modelController` 由适配行 `ModelControllerRow`（`fromCordis(契约,
// `@deepseek-ai/dsh-api-settings-controller`)`）发布——真机上的模型选择器读的就是这一条链。
//
// 判据四条：
// - **转发**：`catalog` / `initializeDefaultModel` 落到契约实例上（返回值原样透传，不包 `RemoteResult`）；
// - **wire 上有 handler**：两个端点都在 `RemoteHandlers` 里（上游 `ui-model-selection` 的 `catalog` 读它）；
// - **真能列出模型**：装真适配行 + 上游类，按名字交 `llm` / `agentDefaultModel` 两份替身面之后，
//   `models/catalog` 出来的目录里有模型（不是「没有发布」，也不是空目录）；
// - **缺依赖不静默**：只装设置面的装配（没有 `llm` / `agentDefaultModel`）照常起得来，但真调
//   `models/*` 时点名缺哪个名字，而不是 `Cannot read properties of undefined`。
import { bootstrapApplication, type ProviderEntry } from "@morlay/zephyr";
import {
  provideApiGateway,
  provideRemoteGroups,
  provideTypert,
  RemoteHandlers,
} from "@morlay/zephyr-app";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { ModelController } from "../contract/index.ts";
import { ModelControllerRow } from "../model-controller.service.ts";
import { ModelsEndpointRow } from "../server/models.endpoint.ts";
import { modelFacesProviders } from "./support/model-faces.ts";

/** 上游 `ModelController` 的替身：两个方法都记一次调用（只验转发，不验目录）。 */
class ModelControllerStub {
  /** 收到的调用（`catalog` / `initializeDefaultModel`）。 */
  readonly calls: string[] = [];

  /**
   * 模型目录（替身：一个 provider 一条模型）。
   * @returns 目录。
   */
  async catalog(): Promise<{
    default: { provider: string; model: string };
    routableProviders: readonly string[];
    groups: readonly {
      id: string;
      name: string;
      models: readonly { id: string; name: string }[];
    }[];
    failures: readonly { id: string; name: string; message: string }[];
  }> {
    this.calls.push("catalog");
    return {
      default: { provider: "ollama", model: "m1" },
      routableProviders: ["ollama"],
      groups: [{ id: "ollama", name: "Ollama", models: [{ id: "m1", name: "M1" }] }],
      failures: [],
    };
  }

  /** 把第一个可用模型写成默认（替身：只记调用）。 */
  async initializeDefaultModel(): Promise<void> {
    this.calls.push("initializeDefaultModel");
  }
}

/** 一次装配的读数：`handlers` 是 wire 执行面，`row` 是端点行。 */
interface Booted {
  readonly handlers: RemoteHandlers;
  readonly row: ModelsEndpointRow;
}

/**
 * 起最小宿主装配：`ModelsEndpointRow` + 组装载入口（`RemoteHandlers` 从 `provideApiGateway()` 来）。
 * @param providers - 承载者的那几行（替身契约 / 真适配行各一档）。
 * @returns 装配好的读数。
 */
async function boot(providers: readonly ProviderEntry[]): Promise<Booted> {
  const app = await bootstrapApplication({
    providers: [
      ...provideTypert(),
      ...provideApiGateway(),
      ...providers,
      ModelsEndpointRow,
      ...provideRemoteGroups(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return { handlers: app.get(RemoteHandlers), row: app.get(ModelsEndpointRow) };
}

describe("models 的宿主面", { timeout: 30_000 }, () => {
  test("两个方法都转发到上游 ModelController 契约，返回值原样透传", async () => {
    const stub = new ModelControllerStub();
    const { row } = await boot([{ provide: ModelController, useValue: stub }]);
    const catalog = await row.catalog();
    expect(catalog.default, "返回值要原样透传（不包 RemoteResult）").toEqual({
      provider: "ollama",
      model: "m1",
    });
    await row.initializeDefaultModel();
    expect(stub.calls, "两次都要真的落到契约上").toEqual(["catalog", "initializeDefaultModel"]);
  });

  test("wire 上两个端点都有 handler，且落到契约上", async () => {
    const stub = new ModelControllerStub();
    const { handlers } = await boot([{ provide: ModelController, useValue: stub }]);
    const catalog = await handlers.invoke("models/catalog", {});
    expect(catalog).toMatchObject({ default: { provider: "ollama", model: "m1" } });
    await handlers.invoke("models/initializeDefaultModel", {});
    expect(stub.calls, "两个 wire 调用都要真的落到契约上").toEqual([
      "catalog",
      "initializeDefaultModel",
    ]);
  });

  // 真机那一条：适配行（上游控制器）真的发布了 `modelController`，wire 上因此列得出模型——
  // 这是「模型选择器打得开」的宿主侧判据。
  test("适配行发布 modelController：wire 上能列出模型（不是「没有发布」，也不是空目录）", async () => {
    const { handlers } = await boot([...modelFacesProviders(), ModelControllerRow]);
    const catalog = await handlers.invoke("models/catalog", {});
    expect(catalog).toMatchObject({
      default: { provider: "ollama", model: "m1" },
      routableProviders: ["ollama"],
      groups: [
        { id: "ollama", models: [{ id: "m1", name: "M1", reasoning: { defaultEffort: "low" } }] },
      ],
      failures: [],
    });
  });

  // 目录的**内容**是上游 `buildModelCatalog` 算出来的（provider 分组 + reasoning 摊平），
  // 所以这条同时钉住「转发到的是上游实例」，而不是本仓另写的一份目录。
  test("目录内容来自上游实现：provider 分组与 reasoning 都按上游口径摊平", async () => {
    const { row } = await boot([...modelFacesProviders(), ModelControllerRow]);
    const catalog = await row.catalog();
    expect(catalog.groups.map((group) => [group.id, group.name])).toEqual([
      ["ollama", "Ollama Cloud"],
    ]);
    expect(catalog.groups[0]?.models[0]?.reasoning, "reasoning 由上游摊平").toEqual({
      efforts: [{ id: "low", name: "Low" }],
      defaultEffort: "low",
    });
  });

  // 上游 `static inject` 的两份面都不在（只装设置面的装配就是这一档）：装配照常起来，
  // 真有人调 `models/*` 时点名缺哪个名字——不是 `Cannot read properties of undefined`。
  test("没有 llm / agentDefaultModel 的装配起得来，调用时点名缺哪个名字", async () => {
    const { handlers } = await boot([ModelControllerRow]);
    await expect(handlers.invoke("models/catalog", {})).rejects.toThrow(
      /models：装配面没有 .agentDefaultModel./u,
    );
  });
});
