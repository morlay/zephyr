// `models` 组的**宿主行**：继承 `endpoint/` 的契约类，转发到上游 `ModelController` 契约。
//
// 为什么需要这一行：`RemoteGroupsHost` 只认我们自己标了 `@RemoteGroup()` 的宿主实例。上游 `modelController`
// 由 `@deepseek-ai/dsh-api-settings-controller` 的控制器发布，而本仓**没有装那个控制器**（`settings` /
// `credentials` 两组是本仓自己实现的 `SettingEndpointDefault`，它不带模型目录）。于是 `remote.models`
// 那一面挂得出来、`models/*` 却一个 handler 都没有：浏览器（上游 `ui-model-selection` 的 `catalog`）调
// `models/catalog` 是 404，装配期看不出来。
//
// **这一组在本仓没有承载者**（`modelController` 没人发布），所以这里的 shape 是「有行 + 显式报错」：
// 注入用 `inject.optional`，取面在第一次调用时做，缺失就抛一条指名道姓的错误（见 `face()`）。
// 不在 `onInit` 里抛：这一行装在**真机装配**里，而这一组的上游服务在本部署永远没人发布——装配期抛
// 会让整个应用起不来（一个组的 404 不值得白屏），第一次请求时抛才是「替换掉那个 404」的位置。
import type { ModelCatalog } from "@deepseek-ai/dsh-api-settings-controller/types";
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { ModelController } from "@morlay/dsh-setting/contract";
import { ModelsEndpoint } from "@morlay/dsh-setting/endpoint";

/** `models` 组的宿主实现（两个方法都在契约上：`catalog` / `initializeDefaultModel`）。 */
@RemoteGroup()
@Injectable()
export class ModelsEndpointRow extends ModelsEndpoint implements OnInit {
  /**
   * 上游 `ModelController`（`@Injectable({ name: "modelController" })` 的投影契约）。
   *
   * **optional 是它的真实形态**：本仓没有装 `@deepseek-ai/dsh-api-settings-controller` 的控制器行，
   * 这个名字上没有人；必需注入会在装配预检里让整机起不来，而缺的只是「模型目录」这一组。
   */
  private readonly controller = inject.optional(ModelController);

  /** 行 ctx：调用时按上游名补一次（承载体将来由别的行按名字发布时，这里不用改）。 */
  private ctx: Context | undefined;

  // 回**裸值**：`RemoteResult` 由桥与客户端面各包一层，宿主再包就是双包（消费方读 `value` 会拿到 `{ok, value}`）。

  /**
   * 记下本行的 ctx。
   * @param ctx - 行 ctx。
   */
  onInit(ctx: Context): void {
    this.ctx = ctx;
  }

  /**
   * 模型目录：各 provider 的可用模型 + 当前默认模型。
   * @returns 上游那份目录。
   * @throws Error 上游 `modelController` 没有发布（见 {@link face}）。
   */
  override async catalog(): Promise<ModelCatalog> {
    return await this.face().catalog();
  }

  /**
   * 把目录里的第一个可用模型写成默认模型。
   * @throws Error 上游 `modelController` 没有发布（见 {@link face}）。
   */
  override async initializeDefaultModel(): Promise<void> {
    await this.face().initializeDefaultModel();
  }

  /**
   * 取上游契约面：先按令牌，再按上游名（`ctx.get` 是本仓 `Context` 上的公开成员）。
   * @returns 上游 `ModelController`。
   * @throws Error 两种取法都没拿到时抛，文案点名该由谁提供。
   */
  private face(): ModelController {
    const instance: unknown = this.controller ?? this.ctx?.get("modelController", false);
    if (!isModelController(instance)) {
      throw new Error(
        "models：上游 ModelController 服务没有发布——本仓没有装 `@deepseek-ai/dsh-api-settings-controller`" +
          " 的控制器行（本部署的配置面是自研的 `SettingEndpointDefault`，它不带模型目录）。" +
          "要接通 `models/*`，得把那个上游控制器装成一行（或另写一份 `modelController` 的承载者）；" +
          "在那之前这一组只给这条错误，不静默、也不塞替身。",
      );
    }
    return instance;
  }
}

/**
 * 判一个值是不是上游 `ModelController`（本行只用 `catalog` / `initializeDefaultModel`）。
 *
 * 按**用到的成员**判而不是 `instanceof`：`ctx.get` 回的是 cordis 的 traceable Proxy，`instanceof` 会失败。
 * @param value - 取到的实例。
 * @returns 是上游那份面时为 `true`。
 */
function isModelController(value: unknown): value is ModelController {
  if (typeof value !== "object" || value === null) return false;
  return (
    typeof Reflect.get(value, "catalog") === "function" &&
    typeof Reflect.get(value, "initializeDefaultModel") === "function"
  );
}
