// 文件拖拽面（client 行）：上游 `ui-file-drag` 提供 `ctx.fileDrag`（应用内文件传输 + 本地化失败提示）。
//
// 上游 inject 是 `['slots', 'locale']`：`slots` 用来往 `shell.overlay` 注册失败提示，`locale` 是提示文案。
// 适配行**继承契约**（`FileDragClient`，键 `fileDrag`）：消费方按契约令牌 `inject(FileDragClient)` 读它，
// 与本面其它行（`LayoutDefault` / `LocaleDefault` / `ShortcutsDefault`）同形。
import * as FileDragPlugin from "@deepseek-ai/dsh-client-ui-file-drag/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { FileDragClient, LocaleClient } from "@morlay/zephyr-app/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-app/contract";

@Injectable()
export class FileDragDefault extends fromCordis(FileDragClient, FileDragPlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(LocaleClient);

  async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { slots: this.slots, locale: this.locale });
  }
}
