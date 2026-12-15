// 权限的浏览器半：上游 `ui-permission-presets` 的 **client 行**。
//
// 入口必须是 `./client`：包根的 `index.ts` 是 node 半（空 `apply`），装它不会注册任何东西
// （输入区的档位选择器与设置里的默认档位行都来自 client 行的 `apply`）。
import * as UiPermissionPlugin from "@deepseek-ai/dsh-client-ui-permission-presets/client";
import { CommandUiClient } from "@morlay/dsh-command/contract";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ClientConnection, RemoteClient } from "@morlay/zephyr-app/ui";
// 远端身份只从 `./endpoint`（client-safe）取：包根带三个宿主 service，浏览器半引不得。
import { PermissionPresetsEndpoint } from "@morlay/dsh-permission/endpoint";
import { remoteNamespaceKey } from "@morlay/zephyr-app/ui";
import { namespaceOf, whenNamespaceOf } from "./remote-namespace.ts";
import { ConfigForms, Locale, SettingsSchema, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class UiPermission extends fromCordis(UiPermissionPlugin) {
  private readonly remote = inject(RemoteClient);

  private readonly connection = inject(ClientConnection);

  private readonly sessions = inject(SessionController);

  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly configForms = inject(ConfigForms);

  private readonly settingsSchema = inject(SettingsSchema);

  /** 上游这一行把 `/permission` 的弹层装饰挂到命令 UI 上（`/` 面板里因此有这一条）。 */
  private readonly commandUi = inject(CommandUiClient);

  override async onInit(ctx: Context): Promise<void> {
    // 权限面板读两组：「权限预设组」（预设目录）与「设置组」（默认档位的读写），两组都由装载行挂
    // （`PermissionPresetsEndpointClient` / `SettingsEndpointClient` 各自声明，本行不自己 `$mount`）。
    // settings 面的就位由 `SettingsHost` 保证（它提供 `configForms`，本行注入所以排在它之后）；
    // 权限预设这一面没有别的依赖边，所以要**等**：上游 `PermissionCatalogDirectory` 构造期就调 `.catalog()`。
    await whenNamespaceOf(this.remote, PermissionPresetsEndpoint);
    if (namespaceOf(this.remote, PermissionPresetsEndpoint) === undefined) {
      throw new Error(
        `${remoteNamespaceKey(PermissionPresetsEndpoint)} 没挂上：清单里要有 PermissionPresetsEndpointClient（装载行照它挂 descriptor）`,
      );
    }
    // 直接把 `RemoteClient` 的实例交给上游：它的命名空间（`remote.permissionPresets` / `remote.settings`）
    // 是实例上 Proxy 回落出来的动态属性，上游按属性链读就落在同一份 face 上。
    const remote = this.remote;
    await this.mount(ctx, undefined, {
      commandUi: this.commandUi,
      connection: this.connection,
      sessions: this.sessions,
      slots: this.slots,
      locale: this.locale,
      remote,
      configForms: this.configForms,
      settingsSchema: this.settingsSchema,
    });
  }
}
