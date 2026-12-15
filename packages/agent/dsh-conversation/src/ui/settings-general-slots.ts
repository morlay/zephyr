// 设置面板的一行（上游 `ui-settings` / `ui-settings-general` / `ui-settings-models`）。
import * as UiSettingsGeneralPlugin from "@deepseek-ai/dsh-client-ui-settings-general/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ClientConnection, RemoteClient, RemoteAccessClient } from "@morlay/zephyr-app/ui";
import { ConfigForms, Locale, ShortcutsClient, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SettingsGeneralSlots extends fromCordis(UiSettingsGeneralPlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly connection = inject(ClientConnection);

  private readonly remote = inject(RemoteClient);

  private readonly configForms = inject(ConfigForms);

  private readonly shortcuts = inject(ShortcutsClient);

  private readonly remoteAccess = inject(RemoteAccessClient);

  override async onInit(ctx: Context): Promise<void> {
    // settings 组的挂载点是 SettingsHost（它提供 configForms，本行注入所以排在它之后）。
    // 每行各挂一份的代价是同一份 descriptor 登记多次：上游 registry 按 package 查重，换个 remote 实现就撞。
    await this.mount(ctx, undefined, {
      slots: this.slots,
      locale: this.locale,
      connection: this.connection,
      remote: this.remote,
      configForms: this.configForms,
      shortcuts: this.shortcuts,
      modules: MODULES_PLACEHOLDER,
      remoteAccess: this.remoteAccess,
    });
  }
}

/**
 * `ctx.modules` 的占位面。
 *
 * 上游 `ui-settings-general`（设置面板的壳：`sidebar.settings` + 分节导航）会读
 * `ctx.modules.entries`（client 模块系统，用来提示"宿主版本变了，重载页面"）。那套东西来自 kernel 的
 * Loader（`loader.internal`），本仓的 vite 装配没有它 —— 给一个空面：设置面板可用，
 * 「宿主版本变化提示」这一项降级。
 */
const MODULES_PLACEHOLDER = {
  entries: {
    dismissRelease: (): void => {},
    releaseChange: {
      getSnapshot: (): undefined => undefined,
      subscribe: (): (() => void) => () => {},
    },
  },
};
