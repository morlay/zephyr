// `ResourcePinner` 的适配行：把 UI 机制要的「钉住资源」这一格桥接到 client 能力的 `resources` 面。
//
// UI 机制（右栏控制器）不依赖 client 能力，所以那一侧只声明缝（`@morlay/zephyr-ui` 的 `ResourcePinner`），
// 真实现由装配这一侧给（`resources.pin` 归 `ResourcesDefault`）。
import { inject, Injectable } from "@morlay/zephyr";
import { ResourcePinner } from "@morlay/zephyr-ui/contract";
import { ResourcesClient } from "@morlay/zephyr-app/contract";

/** 资源保留：转发给本仓的 `resources` 面。 */
@Injectable()
export class ResourcePinDefault extends ResourcePinner {
  private readonly resources = inject(ResourcesClient);

  pin(address: string, signal: AbortSignal): void {
    this.resources.pin(address, signal);
  }
}
