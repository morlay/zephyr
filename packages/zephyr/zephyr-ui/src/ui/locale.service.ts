import * as LocalePlugin from "@deepseek-ai/dsh-client-locale/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import { ConfigFormsClient } from "@morlay/zephyr-ui/contract";
import { LocaleClient } from "@morlay/zephyr-ui/contract";

@Injectable()
export class LocaleDefault extends fromCordis(LocaleClient, LocalePlugin) {
  private readonly slots = inject(Slots);

  private readonly configForms = inject(ConfigFormsClient);

  async onInit(ctx: Context): Promise<void> {
    // 上游 `locale` 的 `inject` 还带 `remote`：那一行的契约归 client 能力（`@morlay/zephyr-app`），
    // UI 机制不认识它——`remote` 由装配按上游注册名从 cordis store 读到（`fromCordis` 的按名读），
    // 顺序由上游声明的 `inject` 名单补依赖边。
    await this.mount(ctx, undefined, {
      slots: this.slots,
      configForms: this.configForms,
    });
  }
}
