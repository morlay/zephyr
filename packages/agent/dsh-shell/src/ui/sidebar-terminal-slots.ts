// 右栏的「终端」标签（上游 `ui-sidebar-terminal`）。
//
// 它要的 `webTerminals` 由 `./web-terminals.service.ts` 建（契约在 `contract/web-terminals.contract.client.ts`）。
import * as UiSidebarTerminalPlugin from "@deepseek-ai/dsh-client-ui-sidebar-terminal/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { WebTerminalsClient } from "@morlay/dsh-shell/contract";
import {
  Locale,
  ShortcutsClient,
  SidebarRight,
  SidebarRightTabs,
  Slots,
  ThemeClient,
} from "@morlay/zephyr-ui/contract";

@Injectable()
export class SidebarTerminalSlots extends fromCordis(UiSidebarTerminalPlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly theme = inject(ThemeClient);

  private readonly shortcuts = inject(ShortcutsClient);

  /** `SidebarRight` 现在有真面（`SidebarRightFace = Context["sidebarRight"]`），走注入。 */
  private readonly sidebarRight = inject(SidebarRight);

  /** `sidebarRightTabs` 有真面令牌（`SidebarRightTabsFace`），走注入。 */
  private readonly sidebarRightTabs = inject(SidebarRightTabs);

  /** 上游按 cordis 服务名读 `webTerminals`：从建它的那一行**显式取实例**，不按名字读 store。 */
  private readonly webTerminals = inject(WebTerminalsClient);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      slots: this.slots,
      locale: this.locale,
      theme: this.theme,
      shortcuts: this.shortcuts,
      sidebarRight: this.sidebarRight,
      sidebarRightTabs: this.sidebarRightTabs,
      webTerminals: this.webTerminals.terminals,
    });
  }
}
