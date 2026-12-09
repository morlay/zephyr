// `models` 组的**宿主实现**：继承 `endpoint/` 的契约类，转发到上游 `ModelController` 契约
// （`catalog` 是模型目录、`initializeDefaultModel` 是「把默认模型设成第一个可用模型」）。
//
// 组名从契约类继承（`@RemoteGroup()` 不写名字），端点名只有一个 home：`endpoint/models.endpoint.ts`。
// 上游实例由 `ModelControllerRow`（适配行：`fromCordis(ModelController, @deepseek-ai/dsh-api-settings-controller)`，
// 见 `../model-controller.service.ts`）发布——`fromCordis(...)` 与 `extends ModelsEndpoint` 都是继承，
// 只能二选一，所以拆成两行；装配面两行一起装（`server/setting.provide.ts`）。
import type { ModelCatalog } from "@deepseek-ai/dsh-api-settings-controller/types";
import { inject, Injectable } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { ModelController } from "@morlay/dsh-setting/contract";
import { ModelsEndpoint } from "@morlay/dsh-setting/endpoint";

/** `models` 组的宿主实现（两个方法都在契约上：`catalog` / `initializeDefaultModel`）。 */
@RemoteGroup()
@Injectable()
export class ModelsEndpointRow extends ModelsEndpoint {
  /** 上游 `ModelController`（令牌 `modelController`）：模型目录与默认模型命令的唯一实现。 */
  private readonly controller = inject(ModelController);

  // 回**裸值**：`RemoteResult` 由桥与客户端面各包一层，宿主再包就是双包（消费方读 `value` 会拿到 `{ok, value}`）。

  /**
   * 模型目录：各 provider 的可用模型 + 当前默认模型。
   * @returns 上游那份目录。
   */
  override async catalog(): Promise<ModelCatalog> {
    return await this.controller.catalog();
  }

  /**
   * 把目录里的第一个可用模型写成默认模型。
   */
  override async initializeDefaultModel(): Promise<void> {
    await this.controller.initializeDefaultModel();
  }
}
