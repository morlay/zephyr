// 上游 `ui-open-in-app` 的 client 行：文件 / 会话的「在应用里打开」与右上角的 Open In 分体按钮。
//
// 它同时提供三块能力，缺一块都表现为「右键菜单是个空壳 / 右上角没有按钮」：
//   1. `target: 'file'` 的菜单项（`open-in-app.file`）；
//   2. `target: 'session'` 的菜单项（`open-in-app.reveal`，在访达中显示）；
//   3. 会话标题栏的 Open In… 分体按钮（注册在 `conversation.session.header.utilities`）。
//
// 上游的 `export const inject` 是 11 个**服务名**：全部由依赖表按上游名交进去。
import * as UiOpenInAppPlugin from "@deepseek-ai/dsh-client-ui-open-in-app/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { SidebarRight, SidebarRightTabs } from "../ports.ts";
import {
  ContextMenusClient,
  LayoutClient,
  Locale,
  ShortcutsClient,
  Slots,
} from "@morlay/zephyr-ui/contract";

/**
 * \`openInApp\` 的契约：上游这一行**不提供任何服务**，只往槽位与菜单表里注册条目。
 *
 * 写出来是为了让 \`fromCordis(契约, 实现)\` 的双参形态保持统一（装任何上游实现之前先说清它的面，
 * 哪怕这个面是「没有」）。
 */
@Injectable()
export abstract class OpenInApp {}

@Injectable()
export class OpenInAppSlots extends fromCordis(OpenInApp, UiOpenInAppPlugin, {
  deps: {
    contextMenus: ContextMenusClient,
    sidebarRight: SidebarRight,
    sidebarRightTabs: SidebarRightTabs,
    sessions: SessionController,
    slots: Slots,
    locale: Locale,
    remote: RemoteClient,
    shortcuts: ShortcutsClient,
    layout: LayoutClient,
  },
}) {}
