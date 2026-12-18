// 上游侧栏骨架（client 行）：品牌、新建会话、panellist、设置与折叠全部由 `ui-sidebar` 渲染。
//
// 骨架是 `sidebar` 那个 single 位置的声明方——`sidebar.workspaces` 里的上游 `WorkspaceBrowser`、
// `sidebar.settings`、`sidebar.footer.action` 这些条目都挂在它下面。
import * as UiSidebarPlugin from "@deepseek-ai/dsh-client-ui-sidebar/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import { LayoutClient, Locale, ShortcutsClient, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class SidebarSlots extends fromCordis(UiSidebarPlugin, {
  deps: {
    slots: Slots,
    layout: LayoutClient,
    // 「新建会话」按钮走 `uiWorkspace.startSession()`（它会先选当前/最近的 workspace）。
    uiWorkspace: UiWorkspace,
    locale: Locale,
    shortcuts: ShortcutsClient,
  },
}) {}
