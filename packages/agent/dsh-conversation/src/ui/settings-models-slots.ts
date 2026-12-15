// 设置面板的一行（上游 `ui-settings` / `ui-settings-general` / `ui-settings-models`）。
import * as UiSettingsModelsPlugin from "@deepseek-ai/dsh-client-ui-settings-models/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { fixedSyncedConfig, RemoteClient } from "@morlay/zephyr-app/ui";
import { SettingsSchema } from "./ui-settings.token.ts";
import { ConfigForms, Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SettingsModelsSlots extends fromCordis(UiSettingsModelsPlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly remote = inject(RemoteClient);

  private readonly configForms = inject(ConfigForms);

  private readonly settingsSchema = inject(SettingsSchema);

  override async onInit(ctx: Context): Promise<void> {
    // 上游 0.2.3 起这份 client 的 `Config` 由 Host 同步（`credentialOnboarding`）：没通道时给"未配置"。
    await this.mount(ctx, fixedSyncedConfig(["credentialOnboarding"]), {
      slots: this.slots,
      locale: this.locale,
      remote: this.remote,
      // `remote.llm` / `remote.settings` 都不在这里挂：两组的客户端形态分别住 agent 域与本包的设置入口行
      // （`provideConversationUi()` 里排在本行之前），descriptor 由装载行挂。上游按 cordis 服务名读它们。
      configForms: this.configForms,
      settingsSchema: this.settingsSchema,
    });
  }
}
