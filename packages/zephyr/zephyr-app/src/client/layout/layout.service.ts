import * as LayoutPlugin from "@deepseek-ai/dsh-client-ui-layout/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Locale } from "../locale/locale.contract.ts";
import { Slots } from "../renderer/slots.contract.ts";
import { ILayout, Shortcuts, ThemeRuntime } from "@morlay/zephyr-app/contract";

@Injectable()
export class LayoutDefault extends fromCordis(ILayout, LayoutPlugin) {
  private readonly slots = inject(Slots);

  private readonly theme = inject(ThemeRuntime);

  private readonly locale = inject(Locale);

  private readonly shortcuts = inject(Shortcuts);

  async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      slots: this.slots,
      theme: this.theme,
      locale: this.locale,
      shortcuts: this.shortcuts,
    });
  }
}
