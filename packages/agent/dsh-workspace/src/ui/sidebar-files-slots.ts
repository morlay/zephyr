// 右栏的「文件夹」标签（上游 `ui-sidebar-files` 的 client 半）。
//
// **独立组件**（留本域）：只依赖 `sidebarRight` / `sidebarRightTabs`（框架通用令牌）与本域的「工作区文件组」
// 数据面，不需要 `uiSession` 这类跨域 UI 上下文。
//
// 它给右栏注册一类 tab（`files`）：目录树 + 文件预览 + 快捷键（`workspace.files`）。
// `sidebarRight` / `sidebarRightTabs` / `remote` 走依赖表（框架通用令牌有真面，含 `commandTarget` /
// `openTabFromTarget`）；「工作区文件组」那一条按名字读（客户端形态由装载行挂，不在这里交）。
import * as UiSidebarFilesPlugin from "@deepseek-ai/dsh-client-ui-sidebar-files/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import {
  Locale,
  ShortcutsClient,
  SidebarRight,
  SidebarRightTabs,
  Slots,
} from "@morlay/zephyr-ui/contract";

@Injectable()
export class SidebarFilesSlots extends fromCordis(UiSidebarFilesPlugin, {
  deps: {
    slots: Slots,
    locale: Locale,
    remote: RemoteClient,
    shortcuts: ShortcutsClient,
    // `SidebarRight` 现在有真面（含 `commandTarget` / `openTabFromTarget`），走注入。
    sidebarRight: SidebarRight,
    // `SidebarRightTabs` 有真面令牌，走注入。
    sidebarRightTabs: SidebarRightTabs,
  },
}) {
  // `sidebarRight` / `sidebarRightTabs` / `remote` 全部走字段注入（`SidebarRight` 现在有真面，
  // 含 `commandTarget` / `openTabFromTarget`）——不再按名字读。
  // **「工作区文件组」的客户端形态是 `WorkspaceFilesEndpointClient`，挂载归装载行**（`RemoteGroupsClient`
  // 按契约上的 `loadTypertRemote` 挂）；装配清单里形态行排在本行之前。
}
