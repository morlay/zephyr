// 上下文菜单的行：上游 `ui-context-menu`（对外面 `ctx.contextMenus`）。
//
// **home 在框架层**：只依赖框架通用令牌（`ContextMenusClient` / `Slots` / `Locale` / `ShortcutsClient`），
// 与 `Layout` / `Theme` 同层——右键菜单是每条界面都要的能力，挂在某个业务域下就等于
// 「不装那个域就没有菜单」（`dsh-conversation` / `dsh-shell` / `zephyr-desktop-panel` 都在用它）。
//
// 侧栏的工作区/会话行现在用**结构化菜单**（`ctx.contextMenus.register`），`ui-workspace` 的 client 行
// 在 `inject` 里点名要它——少这一行，那条 inject 不激活、`ui-workspace` 整个不跑，
// 侧栏就只剩壳（界面上表现为 `cannot get property "contextMenus" without inject`）。
import * as UiContextMenuPlugin from "@deepseek-ai/dsh-client-ui-context-menu/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ContextMenusClient } from "@morlay/zephyr-app/contract";
import { LocaleClient } from "@morlay/zephyr-app/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-app/contract";
import { ShortcutsClient } from "@morlay/zephyr-app/contract";
import { fixedSyncedConfig } from "./synced-config.ts";

// 令牌是**契约**：`fromCordis(契约, 上游)` 的产物已经 `extends 契约`，`@Injectable()` 无参即复用它的令牌。
@Injectable()
export class ContextMenuSlots extends fromCordis(ContextMenusClient, UiContextMenuPlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(LocaleClient);

  private readonly shortcuts = inject(ShortcutsClient);

  override async onInit(ctx: Context): Promise<void> {
    // 上游 `inject = ['slots', 'locale', 'shortcuts']`。
    // 上游 0.2.3 起这份 client 的 `Config` 由 Host 同步（`resolutionTimeoutMs`）：没通道时给"未配置"。
    await this.mount(ctx, fixedSyncedConfig(["resolutionTimeoutMs"]), {
      slots: this.slots,
      locale: this.locale,
      shortcuts: this.shortcuts,
    });
  }
}