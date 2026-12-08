// 输入框旁的模型选择器（上游 `ui-model-selection` 的 **client 半**）。
//
// 上游那一行是**一个插件的两个入口**：`/model` 弹层（往 `commandUi` 注册）与输入区的
// `conversation.input.model` 座位，两者共用它自己建的 `ctx.modelDirectories`（每会话一份目录，
// 数据来自 `session/modelCatalog`，写入走 `session/selectModel`）。本行不重写任何界面：
// 只把它的外部服务按上游注册名接上（`sessions` / `slots` / `locale` / `remote` / 「会话组」 /
// 「子代理组」 / `commandUi` / `uiResponsive`——后三项是 alpha.3 起上游 inject 里多出来的）。
//
// `commandUi` 用真的契约（`@morlay/dsh-command/ui` 的 `CommandUiClient`，实现是上游 `ui-commands` 那一行）：
// 空面会让 `/model` 的贡献被吞掉——`/` 面板里就没有它，而且不报错。
import * as UiModelSelectionPlugin from "@deepseek-ai/dsh-client-ui-model-selection/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Locale, RemoteClient, Slots, UiResponsiveClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-session/endpoint";
import { CommandUiClient } from "@morlay/dsh-command/contract";

import { sessionGroupName } from "@morlay/dsh-session/endpoint";
import { subagentsGroupName } from "@morlay/dsh-agent/endpoint";
import { ModelsEndpoint } from "@morlay/dsh-setting/endpoint";
import { groupNameOf } from "@morlay/zephyr-app/contract";
import { remoteNamespaceKey } from "@morlay/zephyr-app/ui";

@Injectable()
export class ModelSelectionSlots extends fromCordis(UiModelSelectionPlugin) {
  private readonly sessions = inject(SessionController);

  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly remote = inject(RemoteClient);

  private readonly commandUi = inject(CommandUiClient);

  private readonly uiResponsive = inject(UiResponsiveClient);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      sessions: this.sessions,
      slots: this.slots,
      locale: this.locale,
      remote: this.remote,
      [remoteNamespaceKey(sessionGroupName())]: this.remote,
      // 模型选择器可以按子代理换模型（alpha.3 的 `selectModelByUser`）：组由 `@morlay/dsh-agent` 的
      // `SubagentsEndpointClient` 挂上，这里只按同一份组名把名字交给上游。
      [remoteNamespaceKey(subagentsGroupName())]: this.remote,
      // 模型目录组（上游 `ui-model-selection` 的 `catalog` 读 `remote.models.catalog()`）：
      // 组名取自契约（`@RemoteGroup({ name: "models" })`），值同样交给 `RemoteClient` 的回落面。
      [remoteNamespaceKey(groupNameOf(ModelsEndpoint))]: this.remote,
      commandUi: this.commandUi,
      uiResponsive: this.uiResponsive,
    });
  }
}
