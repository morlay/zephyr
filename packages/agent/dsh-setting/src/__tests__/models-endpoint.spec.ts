// `models` 组的**宿主面**：`ModelsEndpointRow` 继承 `endpoint/` 的契约类，把 `models/*` 转发到上游 `ModelController` 契约。
//
// 判据三条：
// - **转发**：`catalog` / `initializeDefaultModel` 落到契约实例上（返回值原样透传，不包 `RemoteResult`）；
// - **不再是 404**：两个方法在 `RemoteHandlers` 上都有 handler（上游 `ui-model-selection` 的 `catalog` 读它）；
// - **没有承载者时不许静默**：本仓没装 `@deepseek-ai/dsh-api-settings-controller` 的控制器，`modelController`
//   这个名字上没有人——那时第一次调用必须抛一条点名「该由谁提供」的错误，而不是 `Cannot read properties of
//   undefined` 或者一个空目录。
import { bootstrapApplication } from "@morlay/zephyr";
import { provideApiGateway, provideRemoteGroups, provideTypert, RemoteHandlers } from "@morlay/zephyr-app";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { ModelController } from "../contract/index.ts";
import { ModelsEndpointRow } from "../server/models.endpoint.ts";

/** 上游 `ModelController` 的替身：两个方法都记一次调用。 */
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
    groups: readonly { id: string; name: string; models: readonly { id: string; name: string }[] }[];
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

/**
 * 起最小宿主装配：替身契约 + 宿主端点行 + 组装载入口（`RemoteHandlers` 从 `provideApiGateway()` 来）。
 * @param withController - 交不交 `ModelController` 契约面；`false` 是「本仓没有承载者」的形态。
 * @returns 装配好的 app 面。
 */
async function boot(withController = true): Promise<{
  handlers: RemoteHandlers;
  row: ModelsEndpointRow;
  stub: ModelControllerStub;
}> {
  const stub = new ModelControllerStub();
  const app = await bootstrapApplication({
    providers: [
      ...provideTypert(),
      ...provideApiGateway(),
      ...(withController ? [{ provide: ModelController, useValue: stub }] : []),
      ModelsEndpointRow,
      ...provideRemoteGroups(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return { handlers: app.get(RemoteHandlers), row: app.get(ModelsEndpointRow), stub };
}

describe("models 的宿主面", { timeout: 30_000 }, () => {
  test("两个方法都转发到上游 ModelController 契约，返回值原样透传", async () => {
    const { row, stub } = await boot();
    const catalog = await row.catalog();
    expect(catalog.default, "返回值要原样透传（不包 RemoteResult）").toEqual({
      provider: "ollama",
      model: "m1",
    });
    await row.initializeDefaultModel();
    expect(stub.calls, "两次都要真的落到契约上").toEqual(["catalog", "initializeDefaultModel"]);
  });

  test("wire 上两个端点都有 handler：不再是 404，且落到契约上", async () => {
    const { handlers, stub } = await boot();
    const catalog = await handlers.invoke("models/catalog", {});
    expect(catalog, `catalog 的返回值：${JSON.stringify(catalog)}`).toMatchObject({
      default: { provider: "ollama", model: "m1" },
    });
    await handlers.invoke("models/initializeDefaultModel", {});
    expect(stub.calls, "两个 wire 调用都要真的落到契约上").toEqual([
      "catalog",
      "initializeDefaultModel",
    ]);
  });

  // 本仓没有 `modelController` 的承载者（配置面是自研的 `SettingEndpointDefault`，它不带模型目录）：
  // 「没发布」这一档必须**点名该由谁提供**，而不是 `Cannot read properties of undefined` 或者静默空目录。
  test("上游 modelController 没发布：第一次调用就抛，文案点名该由谁提供", async () => {
    const { row } = await boot(false);
    await expect(row.catalog()).rejects.toThrow(/models：上游 ModelController 服务没有发布/u);
    await expect(row.catalog()).rejects.toThrow(/dsh-api-settings-controller/u);
  });

  test("wire 上同一档也抛可读错误（不是没人应答的 404）", async () => {
    const { handlers } = await boot(false);
    await expect(handlers.invoke("models/catalog", {})).rejects.toThrow(/ModelController 服务没有发布/u);
  });
});
