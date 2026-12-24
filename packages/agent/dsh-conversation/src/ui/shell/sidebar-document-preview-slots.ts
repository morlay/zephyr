// 右栏的「文件预览」标签（上游 `ui-sidebar-documentpreview` 的 client 半）。
//
// 它 claim 的是 `dsh-resource://file/session/<sessionId>/<path>` 这类 tab 地址——没有它，
// 从文件树点开一个文件会抛 `sidebarRight: no registered tab type claims "dsh-resource://file/…"`。
import * as UiDocumentPreviewPlugin from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { fixedSyncedConfig, RemoteClient, ResourcesClient } from "@morlay/zephyr-app/ui";
import { SidebarRightTabs } from "../ports.ts";
import { ConfigForms, FileDragClient, Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SidebarDocumentPreviewSlots extends fromCordis(UiDocumentPreviewPlugin, {
  deps: {
    slots: Slots,
    locale: Locale,
    remote: RemoteClient,
    configForms: ConfigForms,
    resources: ResourcesClient,
    // tab 类型注册表：令牌带上游注册名 `sidebarRightTabs`，与 `ctx.get('sidebarRightTabs')` 同一份实例。
    // **这条边靠行序**：注册表是 `SidebarRightSlots` 在 mount 里按名字发布的（值令牌没有实现类，
    // 装配器在该行挂完之后才把它认进令牌表），所以 `provideSessionShellSlots()` 里发布方必须排在本行之前。
    sidebarRightTabs: SidebarRightTabs,
    // 拖拽面：本仓 `ui-file-drag` 那一行（`FileDragDefault`）的真身，上游按 `ctx.fileDrag` 读它。
    // 这条边进依赖图（类令牌有提供者），所以**不靠行序**：那一行排在清单哪里都行。
    fileDrag: FileDragClient,
  },
}) {
  override async onInit(ctx: Context): Promise<void> {
    // 上游这份 client 的 `Config` 由 Host 同步：`office` / `excel` 两档上限，加上 `newFilePreview`
    // （0.4 起该字段不再选择正文——代码预览固定走 `ui-code-viewer` 的 `code.viewer`、见 `CodeViewerSlots`；
    // 字段仍接受两种取值且仍是 volatile 配置，所以同步通道保留）。没通道时三格都给「未配置」。
    await this.mount(ctx, fixedSyncedConfig(["office", "excel", "newFilePreview"]));
  }
}
