import * as ThemePlugin from "@deepseek-ai/dsh-client-ui-theme/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { LocaleClient } from "@morlay/zephyr-ui/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import { ConfigFormsClient } from "@morlay/zephyr-ui/contract";
import { ThemeClient } from "@morlay/zephyr-ui/contract";

@Injectable()
export class ThemeDefault extends fromCordis(ThemeClient, ThemePlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(LocaleClient);

  private readonly configForms = inject(ConfigFormsClient);

  async onInit(ctx: Context): Promise<void> {
    // 上游 `theme` 的 `inject` 还带 `remote`：那一行的契约归 client 能力（`@morlay/zephyr-app`），
    // UI 机制不认识它——`remote` 由装配按上游注册名从 cordis store 读到（`fromCordis` 的按名读），
    // 顺序由上游声明的 `inject` 名单补依赖边。
    await this.mount(ctx, undefined, {
      slots: this.slots,
      locale: this.locale,
      configForms: this.configForms,
    });
  }
}
