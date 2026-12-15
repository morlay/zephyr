// 契约归属：本仓自造 —— 上游没有这个服务面（是另立的能力，不是投影）；出处见 ./index.ts 的对应那一条。
//
// 右栏控制器要的**资源保留**缝：一个 tab 在其 occurrence 存活期间钉住它打开的资源。
//
// `resources` 是 client 能力（归 `@morlay/zephyr-app`），UI 机制不依赖 client 能力——所以这里只声明
// 「谁来钉资源」这一个成员，由装配那一侧的适配行桥接真正的 `resources.pin`（`inject.optional`：
// 没有这条缝时右栏照常工作，只是不钉资源）。
//
// 它是**契约令牌**（`abstract class` + `@Injectable()`），所以住 contract 的手写面（`_internal/`），不在 `ui/`。
import { Injectable } from "@morlay/zephyr";

/** 资源保留面（右栏控制器的可选能力）。 */
@Injectable()
export abstract class ResourcePinner {
  /**
   * 钉住一个资源：`signal` 中止即释放。
   * @param address - 资源地址。
   * @param signal - 存活信号。
   */
  abstract pin(address: string, signal: AbortSignal): void;
}
