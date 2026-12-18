// 右栏的「文件夹」标签（上游 `ui-sidebar-files` 的 client 半）。
//
// **独立组件**（留本域）：只依赖 `sidebarRight` / `sidebarRightTabs`（框架通用令牌）与本域的「工作区文件组」
// 数据面，不需要 `uiSession` 这类跨域 UI 上下文。
//
// 它给右栏注册一类 tab（`files`）：目录树 + 文件预览 + 快捷键（`workspace.files`）。
// 依赖按 cordis 服务名读（`sidebarRight` / `sidebarRightTabs` / 「工作区文件组」）——
// 那三个由上游自己的行发布，**不要放进 deps**：我们的适配行实例只绑契约上声明的方法，
// 上游要的 `commandTarget` / `openTabFromTarget` 不在契约里（放进 deps 拿到的就是一堆 `undefined`）。
import * as UiSidebarFilesPlugin from "@deepseek-ai/dsh-client-ui-sidebar-files/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import {
  Locale,
  ShortcutsClient,
  SidebarRight,
  SidebarRightTabs,
  Slots,
} from "@morlay/zephyr-ui/contract";

@Injectable()
export class SidebarFilesSlots extends fromCordis(UiSidebarFilesPlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly remote = inject(RemoteClient);

  private readonly shortcuts = inject(ShortcutsClient);

  /** `SidebarRight` 现在有真面（含 `commandTarget` / `openTabFromTarget`），走注入。 */
  private readonly sidebarRight = inject(SidebarRight);

  /** `SidebarRightTabs` 有真面令牌，走注入。 */
  private readonly sidebarRightTabs = inject(SidebarRightTabs);

  override async onInit(ctx: Context): Promise<void> {
    // `sidebarRight` / `sidebarRightTabs` / `remote` 全部走字段注入（`SidebarRight` 现在有真面，
    // 含 `commandTarget` / `openTabFromTarget`）——不再按名字读。
    // **「工作区文件组」的客户端形态是 `WorkspaceFilesEndpointClient`，挂载归装载行**（`RemoteGroupsClient`
    // 按契约上的 `loadTypertRemote` 挂）；装配清单里形态行排在本行之前。
    await this.mount(ctx, undefined, {
      slots: this.slots,
      locale: this.locale,
      remote: this.remote,
      shortcuts: this.shortcuts,
      sidebarRight: this.sidebarRight,
      sidebarRightTabs: this.sidebarRightTabs,
      // 带点的名字按字面键给：`withDeps` 只按 `Object.hasOwn` 替换。
    });
  }
}
