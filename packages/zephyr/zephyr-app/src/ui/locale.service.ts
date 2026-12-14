import * as LocalePlugin from "@deepseek-ai/dsh-client-locale/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-app/contract";
import { ConfigFormsClient } from "@morlay/zephyr-app/contract";
import { LocaleClient } from "@morlay/zephyr-app/contract";

@Injectable()
export class LocaleDefault extends fromCordis(LocaleClient, LocalePlugin) {
  private readonly slots = inject(Slots);

  private readonly remote = inject(RemoteClient);

  private readonly configForms = inject(ConfigFormsClient);

  async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      slots: this.slots,
      remote: this.remote,
      configForms: this.configForms,
    });
  }
}
