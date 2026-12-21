// 右栏的「浏览器」页：**直接用上游的 client 半**（`@deepseek-ai/dsh-client-ui-sidebar-browser/client`）。
//
// 桌面形态下它读 `globalThis.dshDesktop.browser`（壳的 preload 给：批 session 分区 + 转开窗请求），在渲染进程里
// 挂 `<webview>`；没有那张面时它自己退回 iframe（web 形态）。地址栏、导航、历史、持久化、多语言、tab 注册
// 全在它那半，这里只把令牌给它——**我们不重写一份**（[ADR](../../../../../zephyr-desktop/zephyr-desktop-shell/.agents/adrs/20261209-桌面浏览器复用上游实现.md)）。
//
// 注册的 tab 类型是 `browser`（`sidebarRightTabs.register(browserDefinition())`），位置名与上游同词：
// `sidebar.right.pane.tab` 与 `sidebar.right.pane.tab.title`。
import * as UiSidebarBrowserPlugin from "@deepseek-ai/dsh-client-ui-sidebar-browser/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { WorkspacesClient } from "@morlay/dsh-workspace/contract";
import {
  Locale,
  ShortcutsClient,
  SidebarRight,
  SidebarRightTabs,
  Slots,
} from "@morlay/zephyr-ui/contract";

/**
 * 浏览器页那一行（上游 client 插件 + 本域给它的令牌）。
 *
 * 顺序：注册表 `sidebarRightTabs` 由 `SidebarRightSlots` 建出来，而 `sidebarRight` 来自 `provideSidebarRight()`——
 * 两者都必须排在本行之前（上游 `apply` 直接 `ctx.sidebarRightTabs.register(...)`）。
 */
@Injectable()
export class SidebarBrowserSlots extends fromCordis(UiSidebarBrowserPlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly sidebarRight = inject(SidebarRight);

  private readonly sidebarRightTabs = inject(SidebarRightTabs);

  /** 上游按 `ctx.inject(['shortcuts'])` 可选取它：有就注册「开新浏览器 tab」的快捷键。 */
  private readonly shortcuts = inject(ShortcutsClient);

  /** Electron 形态要它算「存储账号」（`cwd:<路径>` / `session:<id>`）——也就是 session 分区的粒度。 */
  private readonly workspaces = inject(WorkspacesClient);

  /**
   * 把令牌交给上游那一行。
   * @param ctx - 本行的 ctx。
   */
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, {
      slots: this.slots,
      locale: this.locale,
      sidebarRight: this.sidebarRight,
      sidebarRightTabs: this.sidebarRightTabs,
      shortcuts: this.shortcuts,
      workspaces: this.workspaces,
    });
  }
}
