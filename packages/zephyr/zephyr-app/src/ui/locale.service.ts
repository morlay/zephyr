import * as LocalePlugin from "@deepseek-ai/dsh-client-locale/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/contract";
import { Slots } from "./slots.contract.ts";
import { ConfigForms } from "./config-forms.contract.ts";
import { Locale } from "./locale.contract.ts";

@Injectable()
export class LocaleDefault extends fromCordis(Locale, LocalePlugin) {
  private readonly slots = inject(Slots);

  private readonly remote = inject(RemoteClient);

  private readonly configForms = inject(ConfigForms);

  async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      slots: this.slots,
      remote: this.remote,
      configForms: this.configForms,
    });
  }
}
