// resources 的 **UI 贡献**：把 `resource` keyed hook 挂到 root 标准源（`useResource(address)` 走它）。
//
// 这是「组件/贡献」侧：只依赖 `ResourcesClient` 服务契约，不做服务本身的事。
import { inject } from "@morlay/zephyr";
import { RootStandard, RootStandardSource } from "@morlay/zephyr-ui/contract";
import { ResourcesClient } from "@morlay/zephyr-app/contract";

/** root 标准源行：`resource` keyed hook（`useResource(address)` 走它）。 */
@RootStandard()
export class ResourcesContribution extends RootStandardSource {
  private readonly resources = inject(ResourcesClient);

  /**
   * root 标准源：`resource` keyed hook。
   * @returns 贡献。
   */
  contribution() {
    return {
      // 上游 `KeyedStandardSource` 是 `(key, member?) => HostObservable | undefined`，
      // 这里只用到 `key`（address），第二个形参不接。
      keyedHooks: { resource: (key: string) => this.resources.source(key) },
    };
  }
}
