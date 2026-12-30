// 工作区域的行（上游 `ui-workspace` 的 client 半）：工作区与会话树，对外面 `ctx.uiWorkspace`。
//
// **插槽注册在对话域、实现在 workspace 域**：上游 `ui-workspace` 的 `inject` 里有 `uiSession` 与
// `uiSession:sessionStatus`（未读标记）——这两个服务的 home 是会话界面契约面，而 workspace 域反过来
// 被对话域依赖，直接 import 就是包级环。所以这一行（只做「装上游 + 交依赖表 + 注册槽位」）住在会话域，
// 工作区的数据面（`workspaces` 契约 / 远程绑定 / 文件资源）留在 `@morlay/dsh-workspace`。
import * as UiWorkspacePlugin from "@deepseek-ai/dsh-client-ui-workspace/client";
import { Injectable, type Context } from "@morlay/zephyr";
import { fixedSyncedConfig } from "@morlay/zephyr-app/ui";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient, RemoteAccessClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-session/endpoint";
import { UiSession, UiSessionStatus } from "@morlay/dsh-conversation/contract";
import { WorkspacesClient } from "@morlay/dsh-workspace/contract";
import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import {
  ContextMenusClient,
  LayoutClient,
  Locale,
  ShortcutsClient,
  Slots,
} from "@morlay/zephyr-ui/contract";

@Injectable()
export class WorkspaceSlots extends fromCordis(UiWorkspace, UiWorkspacePlugin, {
  // 上游名 → 令牌：派生字段名就是上游名（关联服务的上游名带冒号，键就照写冒号），`mount` 从派生字段算 deps。
  deps: {
    // 行内右键菜单：上游在它自己的行 ctx 上发布，装配期由 `adoptNamedServices` 映射成同名令牌。
    contextMenus: ContextMenusClient,
    // 会话目录读面（`sessions`）：合同在会话域的端点面，UI 只要读它。
    sessions: SessionController,
    // `uiSession`：上游 `ui-workspace` 的 `inject` 声明里有它。
    uiSession: UiSession,
    // 关联服务的上游名照字面写成带冒号键：`uiSession:sessionStatus` 是未读标记的子服务，deps 按字面键替换上游那次按名读。
    "uiSession:sessionStatus": UiSessionStatus,
    slots: Slots,
    remote: RemoteClient,
    locale: Locale,
    layout: LayoutClient,
    shortcuts: ShortcutsClient,
    remoteAccess: RemoteAccessClient,
    workspaces: WorkspacesClient,
  },
}) {
  override async onInit(ctx: Context): Promise<void> {
    // `ui-workspace` 的 inject 声明：`workspaces`（由 `workspace-controller` 行提供）、
    // `locale` / `layout` / `shortcuts` / `remoteAccess`（我们的契约）、`remote:directoryPicker`（远程关联服务名）。
    // 上游 0.2.3 起这份 client 的 `Config` 由 Host 同步：没有同步通道时给「未配置」。
    // 字段要与上游 `Config` 的 volatile 字段齐（0.4.0-rc.1 加了 `searchRetryMs` / `searchRetryMaxMs`）：
    // 少一个，`browserInjected()` 的 hooks 里就是 `undefined`，渲染时 `observableHook(undefined)` 直接抛
    // `Invalid value used as weak map key`（实测白屏）。
    await this.mount(
      ctx,
      fixedSyncedConfig(["recentViewLimit", "searchRetryMs", "searchRetryMaxMs"]),
    );
  }
}
