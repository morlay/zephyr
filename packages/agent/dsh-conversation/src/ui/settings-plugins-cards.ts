// 插件域「内置」组的 4 张上游卡片（网页搜索与获取、子智能体、Agent 循环、终端）的适配行。
//
// 每张卡片是上游的一个浏览器插件：`apply` 里往 `plugins.item` 注册自己（位置由布局那一条声明，
// 渲染由插件域经设置页的 `main` 条目给）。这里只做适配：包成行、给它要的服务、装进清单。
// 表单的读写由卡片自己的 controller 经 `configForms` 走宿主设置命名空间（`web` / `subagent` /
// `agent-loop` / `bash-sandbox`），页面不重做表单。
//
// `remote:web` / `remote:credentials` / `remote:models` 三个关联服务由 `provideSettingHost()` 的
// 端点客户端行挂（`WebEndpointClient` / `CredentialsEndpointClient` / `ModelsEndpointClient`）。
import * as UiSettingsAgentLoopPlugin from "@deepseek-ai/dsh-client-ui-settings-agent-loop/client";
import * as UiSettingsShellPlugin from "@deepseek-ai/dsh-client-ui-settings-shell/client";
import * as UiSettingsSubagentPlugin from "@deepseek-ai/dsh-client-ui-settings-subagent/client";
import * as UiSettingsWebSearchPlugin from "@deepseek-ai/dsh-client-ui-settings-web-search/client";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { ConfigForms, Locale, Slots } from "@morlay/zephyr-ui/contract";

/** 「网页搜索与获取」卡片（`web` 命名空间；`web-search-deepseek` 那一段本部署没有那个 provider）。 */
@Injectable()
export class SettingsWebSearchCard extends fromCordis(UiSettingsWebSearchPlugin, {
  deps: { slots: Slots, locale: Locale, remote: RemoteClient, configForms: ConfigForms },
}) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}

/** 「子智能体」卡片（`subagent` 与 `subagent-model-selection-settings` 两个命名空间）。 */
@Injectable()
export class SettingsSubagentCard extends fromCordis(UiSettingsSubagentPlugin, {
  deps: { slots: Slots, locale: Locale, remote: RemoteClient, configForms: ConfigForms },
}) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}

/** 「Agent 循环」卡片（`agent-loop` 命名空间：并行工具调用上限）。 */
@Injectable()
export class SettingsAgentLoopCard extends fromCordis(UiSettingsAgentLoopPlugin, {
  deps: { slots: Slots, locale: Locale, configForms: ConfigForms },
}) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}

/** 「终端」卡片（`bash-sandbox` / `pwsh-sandbox` 两个命名空间）。 */
@Injectable()
export class SettingsShellCard extends fromCordis(UiSettingsShellPlugin, {
  deps: { slots: Slots, locale: Locale, configForms: ConfigForms },
}) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}

/**
 * 4 张内置配置卡片的清单（由 `provideSettingUi()` 组合）。
 * @returns provider 条目。
 */
export function provideSettingsPluginCards() {
  return [SettingsWebSearchCard, SettingsSubagentCard, SettingsAgentLoopCard, SettingsShellCard];
}
