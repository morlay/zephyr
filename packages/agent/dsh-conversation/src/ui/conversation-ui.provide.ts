import { type ProviderFeature, type ProviderList } from "@morlay/zephyr";
import { LlmEndpointClient, SubagentsEndpointClient } from "@morlay/dsh-agent/ui";
import { AgentScopesDefault } from "./agent-scopes.service.ts";
import { provideApproval } from "./approval.provide.ts";
import { provideDeliverablesUi } from "./deliverable.provide.ts";
import { providePermissionUi } from "./permission-ui.provide.ts";
import { provideUserQuestionsSlots } from "./permission-slots.provide.ts";
import {
  provideSessionInputSlots,
  provideSessionShell,
  provideSessionSlots,
  provideSessionStatusUi,
} from "./session-ui.provide.ts";
import { SessionOpenerDefault } from "./session-opener.service.ts";
import { provideSessions } from "./sessions.provide.ts";
import { provideSettingHost, provideSettingUi } from "./setting-ui.provide.ts";
import { provideSettingsPluginCards } from "./settings-plugins-cards.ts";
import { provideSessionShellSlots } from "./shell/index.ts";
import { provideSidechatUi } from "./sidechat.provide.ts";
import { CommandPaletteSeat } from "./conversation/command-palette.seat.tsx";
import { SessionSideTab, SessionSideTabBodySeat } from "./conversation/session-side-tab.tsx";

/**
 * 对话域的**浏览器半**：一个入口装完本包的界面面（装配面只写 `[...provideConversationUi()]`）。
 *
 * 内部的先后就是依赖顺序，调用方不再知道行与行谁先谁后：
 * 1. 转发面与两行端点客户端（`AgentScopesDefault` / `subagents` / `llm`）；
 * 2. 会话目录数据面（`provideSessions()`：活目录 + 投影中继 + `session` 组的客户端形态）；
 * 3. 会话壳（`provideSessionShell()` → `uiSession`）与未读标记（`provideSessionStatusUi()`）；
 * 4. 侧栏 / 右栏骨架（`provideSessionShellSlots()`）、主视图与卡片（`provideSessionSlots()`）、
 *    输入区（`provideSessionInputSlots()`）；
 * 5. 旁支会话（`/side`）：往 `commandUi` 与 `sidebarRightTabs` 两张**别人建的注册表**里注册，所以排在 4 之后；
 * 6. 交付物卡片 + 右栏「交付物」页签；
 * 7. 设置入口行（`configForms` / `settingsSchema` 的真实现）与页面位置（通用页 / 模型页 / 模型选择器）；
 *    设置面的**两形态**（zephyr 页面壳形态 / 上游 `ui-settings-general` 形态）由调用方传 feature 切：
 *    不装路由行的装配写 `provideConversationUi(upstreamSettingsShell)`，装路由行的写 `provideConversationUi()`；
 * 8. 会话作用域的 opener 行（装配期注册进 `ScopeOpeners` 的 `session` 那条；前置 `uiWorkspace` 由调用方的那一行给）；
 * 9. 权限面、批准弹层、用户提问与批准两个位置；
 *
 * **跨包的先后不在这一层**：`provideWorkspaceUi()`（侧栏要 `uiWorkspace`）与 `provideCommandUi()`（输入区要
 * `remote.commands`）排在调用方之前即可——那两条边是 `inject` 声明，拓扑排序另有保证。
 *
 * @param features - 设置面的形态 feature（`upstreamSettingsShell` 切回上游形态；省略即 zephyr 页面壳形态）。
 * @returns provider 清单。
 */
export function provideConversationUi(...features: ProviderFeature[]): ProviderList {
  return [
    // 转发请求（审批、用户提问）到浏览器只剩 `agentId`：这张表把它解析回会话作用域，
    // 否则 listener 认不出会话、直接 `next()`——界面上是一张卡都不弹。
    AgentScopesDefault,
    // `remote.subagents` / `remote.llm` 的客户端形态住 agent 域（descriptor 由装载行照它们挂）：
    // 会话界面的子代理入口与设置页的模型目录都读那两面，所以排在下面那些界面行之前。
    SubagentsEndpointClient,
    LlmEndpointClient,
    // 会话目录数据面（`sessions` / 投影中继 / `session` 组的客户端形态）：壳与界面都读它。
    ...provideSessions(),
    ...provideSessionShell(),
    ...provideSessionStatusUi(),
    // 路由行把地址里的会话参数落到「当前会话」的那一缝（不装路由行时没有调用方）。
    SessionOpenerDefault,
    ...provideSessionShellSlots(),
    ...provideSessionSlots(),
    ...provideSessionInputSlots(),
    // **这里没有 `conversation` 的一行**：那个名字归上游 `ConversationController`（会话主视图行在自己的
    // `apply` 里注册它）。再立一条同名契约行会把名字占掉——上游控制器整行失败，composer 的 inject 拿到
    // `fileUploads: undefined`。消费方按名字读它（见 `conversation/conversation.controller.ts`）。
    // 命令弹层的座位：行为在 `@morlay/dsh-command`（`CommandPaletteStore`），插槽接线在本包。
    CommandPaletteSeat,
    ...provideSidechatUi(),
    ...provideDeliverablesUi(),
    // 右栏会话 tab（`session://<id>`）：资源 provider + `kind=session` 的 tab 定义 + body 座位。
    SessionSideTab,
    SessionSideTabBodySeat,
    ...provideSettingHost(),
    // 形态 feature 原样交给设置面那一段（两形态的切换口在 `provideSettingUi`）。
    ...provideSettingUi(...features),
    // 设置页「内置」组的 4 张上游卡片（`plugins.item`）：它们要 `provideSettingHost()` 挂出来的
    // `remote:web` / `remote:credentials` / `remote:models`，所以只在整装入口里装，不在 `provideSettingUi` 的页面段里。
    ...provideSettingsPluginCards(),
    ...providePermissionUi(),
    ...provideApproval(),
    ...provideUserQuestionsSlots(),
  ];
}
