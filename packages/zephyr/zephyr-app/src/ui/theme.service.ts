import * as ThemePlugin from "@deepseek-ai/dsh-client-ui-theme/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { LocaleClient } from "@morlay/zephyr-app/contract";
import { RemoteClient } from "@morlay/zephyr-app/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-app/contract";
import { ConfigFormsClient } from "@morlay/zephyr-app/contract";
import { ThemeClient } from "@morlay/zephyr-app/contract";

@Injectable()
export class ThemeDefault extends fromCordis(ThemeClient, ThemePlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(LocaleClient);

  private readonly remote = inject(RemoteClient);

  private readonly configForms = inject(ConfigFormsClient);

  async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      slots: this.slots,
      locale: this.locale,
      remote: this.remote,
      configForms: this.configForms,
    });
  }
}
