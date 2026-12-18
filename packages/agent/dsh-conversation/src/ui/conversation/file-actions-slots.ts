// 上游 `ui-file-actions` 的 client 行：右键文件路径时的「显示」与「复制路径」。
//
// 上游 `export const inject = []`，真正的依赖在 `apply` 里的 `ctx.inject([...])`：
// `contextMenus` / `slots` / `locale` / `remote` / `remote.workspaceFiles` / `remote.session`。
import * as UiFileActionsPlugin from "@deepseek-ai/dsh-client-ui-file-actions/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { ContextMenusClient, Locale, Slots } from "@morlay/zephyr-ui/contract";

/**
 * \`fileActions\` 的契约：与 \`OpenInApp\` 同理——这一行只注册菜单项，不提供服务。
 */
@Injectable()
export abstract class FileActions {}

@Injectable()
export class FileActionsSlots extends fromCordis(FileActions, UiFileActionsPlugin, {
  deps: { contextMenus: ContextMenusClient, slots: Slots, locale: Locale, remote: RemoteClient },
}) {}
