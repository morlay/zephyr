// client 链的装配顺序：提供方在前（Connection → Typert → Remote → Slots → ResourcesClient → Access → …）。
//
// **投影读面不在链里**：「哪条宿主流喂投影」是域的事实（本仓的 `session/control` 中继在
// `@morlay/dsh-conversation/ui` 的整装入口内部）；框架只提供通用的 `ProjectionValueStore`。
//
// UI 机制的**全量清单**从 `@morlay/zephyr-ui/ui` 的 `provideUi` 取（slots / 渲染面 / 布局 / 主题 / 字典 /
// 快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏动作面）；本包只按链的位置把它排进来。
// 行序不靠清单：`Slots` 要排在 `ResourcesClient` / `Access` 之前，`Theme` 要等真 `configForms`（装配面的
// `SettingsHost`），`Layout` 要等 `theme`——都由 `inject` 边拓扑排序决定。
import { inject, Injectable, provide } from "@morlay/zephyr";
import { ThemeClient } from "@morlay/zephyr-ui/contract";
import { provideUi } from "@morlay/zephyr-ui/ui";
import { provideClientConnection } from "./connection.provide.ts";
import { provideClientTypert } from "./typert.provide.ts";
import { provideClientRemote } from "./remote.provide.ts";
import { provideClientRemoteGroups } from "./remote-groups.client.ts";
import { provideResources } from "./resources.provide.ts";
import { ResourcePinDefault } from "./resource-pin.service.ts";
import { provideAccess } from "./remote-access.provide.ts";

/**
 * 依赖哨兵：`theme` 必须有人提供（它是 `provideUi()` 清单里的一行，缺了会以别的行报错出现）。
 */
@Injectable()
class ClientChainRequiresTheme {
  // oxlint-disable-next-line eslint/no-unused-private-class-members -- 依赖哨兵：字段在装配期由占位扫描消费（按实例字段建 inject 边），静态上没人读
  private readonly theme = inject(ThemeClient);
}

export const provideClientChain = provide([
  ...provideClientConnection(),
  ...provideClientTypert(),
  ...provideClientRemote(),
  // remote 组的**客户端半**：把每个 `@RemoteGroup` 的 descriptor `$mount` 给 `Remote`（`remote.<组>` 可读）。
  ...provideClientRemoteGroups(),
  // UI 机制全量（slots 本体 + 两个适配面 + 渲染器安装 + 挂载 + 布局 / 主题 / 字典 / 快捷键 / 右键菜单 /
  // 文件拖拽 / 响应式 / 右栏动作面）。
  ...provideUi(),
  ...provideResources(),
  // 右栏控制器要的「钉住资源」：`resources` 的适配行，排在它之前（按 `inject` 边排序）。
  ResourcePinDefault,
  ...provideAccess(),
  ClientChainRequiresTheme,
]);
