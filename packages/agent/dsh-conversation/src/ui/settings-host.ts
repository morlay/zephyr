// 设置面板的服务层（上游 `ui-settings`）：本行只声明 `configForms` 契约；apply 顺手 `provide` 的
// `settingsSchema` 由 mount 按它自己的注册名发布（同名令牌 `SettingsSchema` 在装配末尾被按名字采纳）。
// 上游那面的本地承载者是 `@morlay/zephyr-ui`（设置页 UI 能力在框架层），从此取。
import { UiSettingsPlugin } from "@morlay/zephyr-ui/ui";
import { ConfigForms } from "@morlay/zephyr-ui/contract";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient, RemoteGroupFaces } from "@morlay/zephyr-app/ui";
import { SettingsEndpoint } from "@morlay/dsh-setting/endpoint";

@Injectable()
export class SettingsHost extends fromCordis(ConfigForms, UiSettingsPlugin, {
  deps: { remote: RemoteClient },
}) {
  /** 组面就位的读口：注入它就把本行排到装载行之后（装配期的依赖边），不再自己轮询。 */
  private readonly faces = inject(RemoteGroupFaces);

  override async onInit(ctx: Context): Promise<void> {
    // `settings` 组的挂载归**装载行**（`SettingsEndpointClient` 声明了这一组）：本行不自己 `$mount`。
    // 上游 `ui-settings` 的 apply 期就读 `ctx.remote.settings`，所以等这一面就位再 mount；
    // 等不到时读口抛统一错误面（`RemoteGroupNotReadyError`，带 `remote.settings`），失败点落在装配期。
    await this.faces.require(SettingsEndpoint);
    await this.mount(ctx);
  }
}
