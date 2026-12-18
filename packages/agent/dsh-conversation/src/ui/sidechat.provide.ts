// 上游实验包 sidechat 的浏览器半：composer 的 `/side` 命令 + 右栏「旁支会话」页签。
//
// 它把当前会话在**最近一个完成的 Turn** 处 fork 成子会话（子会话头记 `origin: 'side'`，左侧会话列表不列它），
// 并在右栏为子会话开一个页签。一次 `apply` 注册四件事：`commandUi` 的 `/side`、`resources` 的
// `dsh-resource://sidechat/session/<id>` 资源、`sidebarRightTabs` 的 kind `sidechat`，以及
// `sidebar.right.pane.tab` / `sidebar.right.pane.tab.title` 两个座位 —— 正文里的子会话由
// `sidechat.conversation` 子槽渲染（宿主是上游 `ui-conversation` 的 `conversation.content`）。
//
// 上游服务名按名字交进 `mount` 的 deps（与本目录 `shell/sidebar-document-preview-slots.ts` 同一写法）：
// 依赖边由 deps 给，不靠清单位置。但仍有**一条行序约束**，两边都是「注册表由别人建」：
// `sidebarRightTabs` 由 `provideSessionShellSlots()` 的右栏行发布，`commandUi` 由
// `provideSessionInputSlots()` 的 `CommandUiSlot` 发布 —— 所以本行排在两者之后。
import * as SidechatPlugin from "@deepseek-ai/dsh-client-ui-sidechat/client";
import { inject, Injectable, provide, type Context, type ProviderList } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ResourcesClient } from "@morlay/zephyr-app/ui";
import { CommandUiClient } from "@morlay/dsh-command/contract";
import type { ConversationClient } from "@morlay/dsh-conversation/contract";
import { SessionController, UiWorkspaceClient } from "@morlay/dsh-conversation/contract";
import { WorkspacesClient } from "@morlay/dsh-workspace/contract";
import { UiConversation } from "./conversation/conversation.token.ts";
import { conversationControllerOf } from "./conversation/conversation.controller.ts";
import { Locale, SidebarRight, SidebarRightTabs, Slots } from "@morlay/zephyr-ui/contract";

/** sidechat 的浏览器半行。 */
@Injectable()
export class SidechatSlots extends fromCordis(SidechatPlugin) {
  private readonly slots = inject(Slots);

  private readonly locale = inject(Locale);

  private readonly resources = inject(ResourcesClient);

  private readonly sidebarRight = inject(SidebarRight);

  private readonly sidebarRightTabs = inject(SidebarRightTabs);

  private readonly sessions = inject(SessionController);

  private readonly commandUi = inject(CommandUiClient);

  /**
   * 会话绑定面：上游那一行用它把子会话的「继承历史折叠」打开/收起（`sidechat` 资源打开时）。
   * 与同目录其它行一样按令牌注入（它由会话界面那一行发布，名字 `uiConversation`）。
   */
  private readonly uiConversation = inject(UiConversation);

  /** 工作区列表面（旁支会话要判子会话是否已归档，归档/未归档也走它）：上游按 ctx.workspaces 读。 */
  private readonly workspaces = inject(WorkspacesClient);

  /** 工作区界面面（打开父会话、未归档子会话）：上游按 ctx.uiWorkspace 读。 */
  private readonly uiWorkspace = inject(UiWorkspaceClient);

  /**
   * 装上游 `apply`。
   *
   * `conversation`（输入区面：搬草稿、取消、翻旧）**按名字取，不是令牌依赖**：那个名字归上游
   * `ConversationController`（会话主视图行自行注册），本仓再立一条同名契约行会把名字占掉、把控制器挤掉
   * （见 `conversation/conversation.controller.ts`）。顺序由 `inject(UiConversation)` 保证——那是发布它的那一行。
   *
   * 这一项走 `mount` 的第三参逃生口：它**运行期才拿得到**（从行 ctx 按名字取控制器），而依赖表在类声明处
   * 求值、读不到 ctx——表里能表达的令牌一律进表。
   * @param ctx - 行 ctx。
   */
  override async onInit(ctx: Context): Promise<void> {
    const conversation: ConversationClient = conversationControllerOf(ctx);
    await this.mount(ctx, undefined, {
      slots: this.slots,
      locale: this.locale,
      resources: this.resources,
      sidebarRight: this.sidebarRight,
      sidebarRightTabs: this.sidebarRightTabs,
      sessions: this.sessions,
      commandUi: this.commandUi,
      // 字面键：上游按 `ctx.uiConversation` 读它。
      uiConversation: this.uiConversation,
      workspaces: this.workspaces,
      uiWorkspace: this.uiWorkspace,
      conversation,
    });
  }
}

/**
 * 旁支会话（`/side`）的行。
 * @returns provider 清单。
 */
export function provideSidechatUi(): ProviderList {
  return provide([SidechatSlots])();
}
