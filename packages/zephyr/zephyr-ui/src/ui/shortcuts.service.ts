import ShortcutsPlugin from "@deepseek-ai/dsh-client-shortcuts/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { LocaleClient } from "@morlay/zephyr-ui/contract";
import { ShortcutsClient } from "@morlay/zephyr-ui/contract";
import { fixedSyncedRef } from "./synced-ref.ts";

@Injectable()
export class ShortcutsDefault extends fromCordis(ShortcutsClient, ShortcutsPlugin) {
  private readonly locale = inject(LocaleClient);

  async onInit(ctx: Context): Promise<void> {
    // 上游是 `Service` 子类：构造的第二参就是它的 config（`fromCordis` 对 Service 分支不走 deps）。
    // 0.2.3 起这个 config 是 Host 同步下来的 `SyncedConfig`，构造里读 `config.stopSequenceMs`。
    await this.mount(ctx, { stopSequenceMs: fixedSyncedRef(undefined) }, { locale: this.locale });
  }
}
