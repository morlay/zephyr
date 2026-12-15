import * as LayoutPlugin from "@deepseek-ai/dsh-client-ui-layout/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { LocaleClient } from "@morlay/zephyr-ui/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import { LayoutClient, ShortcutsClient, ThemeClient } from "@morlay/zephyr-ui/contract";

@Injectable()
export class LayoutDefault extends fromCordis(LayoutClient, LayoutPlugin) {
  private readonly slots = inject(Slots);

  private readonly theme = inject(ThemeClient);

  private readonly locale = inject(LocaleClient);

  private readonly shortcuts = inject(ShortcutsClient);

  async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      slots: this.slots,
      theme: this.theme,
      locale: this.locale,
      shortcuts: this.shortcuts,
    });
  }
}
