// 设置面板的服务层（上游 `ui-settings`）：本行只声明 `configForms` 契约；apply 顺手 `provide` 的
// `settingsSchema` 由 mount 按它自己的注册名发布（同名令牌 `SettingsSchema` 在装配末尾被按名字采纳）。
// 上游那面的本地承载者是 `@morlay/zephyr-ui`（设置页 UI 能力在框架层），从此取。
import { UiSettingsPlugin } from "@morlay/zephyr-ui/ui";
import { ConfigForms } from "@morlay/zephyr-ui/contract";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { SettingsEndpoint } from "@morlay/dsh-setting/endpoint";
import { remoteNamespaceKey } from "@morlay/zephyr-app/ui";
import { namespaceOf, whenNamespaceOf } from "./remote-namespace.ts";

@Injectable()
export class SettingsHost extends fromCordis(ConfigForms, UiSettingsPlugin) {
  private readonly remote = inject(RemoteClient);

  override async onInit(ctx: Context): Promise<void> {
    // `settings` 组的挂载归**装载行**（`SettingsEndpointClient` 声明了这一组）：本行不自己 `$mount`。
    // 上游 `ui-settings` 的 apply 期就读 `ctx.remote.settings`，所以要等那一面就位再 mount——
    // 装载行的挂载是异步的，微任务级的一次读取常常早于它。
    await whenNamespaceOf(this.remote, SettingsEndpoint);
    // **失败点前移**：等不到这一面时，上游 apply 会崩在读某个成员上，症状最后表现为
    // 「没有提供者：ConfigForms」——离真正的原因很远。这里带上下文抛，指向端点而不是令牌。
    if (namespaceOf(this.remote, SettingsEndpoint) === undefined) {
      throw new Error(
        `${remoteNamespaceKey(SettingsEndpoint)} 没挂上：清单里要有 SettingsEndpointClient（装载行照它挂 descriptor）`,
      );
    }
    await this.mount(ctx, undefined, {
      remote: this.remote,
    });
  }
}
