// 应用侧的 client 装配（**只有装配**）：框架链 + 业务链 + 各域的前端行。
//
// 上游 UI 行按**它服务的领域**放在各自包里（会话界面在 `dsh-conversation`、设置面板在 `dsh-setting`、
// 命令弹层在 `dsh-command/ui`…），这里只决定**装哪些**。每个包一个入口：包内的行与它们的先后由
// 那个 `provideXxx()` 自己组合，装配面不按顺序手拼一包内的多个 provide。
import { type ProviderEntry, type ProviderFeature } from "@morlay/zephyr";
import {
  provideClientChain,
  provideLayout,
  provideTheme,
} from "@morlay/zephyr-app/ui";
import { provideConversationUi } from "@morlay/dsh-conversation/ui";
import { provideCommandUi } from "@morlay/dsh-command/ui";
import { provideSkillUi } from "@morlay/dsh-skill/ui";
import { provideTimelineUi } from "@morlay/dsh-timeline/ui";
import { provideWorkspaceUi } from "@morlay/dsh-workspace/ui";
import { provideAgentTeamUi } from "@morlay/dsh-agent-team/ui";
import { provideFileUploadUi } from "@morlay/dsh-upload/ui";
import { provideJobUi } from "@morlay/dsh-job/ui";
import { provideSessionModeUi } from "@morlay/session-mode/ui";
import { provideBetterSessionUi } from "@morlay/session-rdb/ui";
import { provideDesktopPanelUi } from "@morlay/zephyr-desktop-panel/ui";

/**
 * 应用侧 client 清单：框架链 + 各域前端入口。
 *
 * 顺序**不是**手写的硬约束：`bootstrapApplication` 按 `inject` 声明做拓扑排序（`bootstrap.ts` 的
 * `orderByDependencies`），提供者一定排在消费者之前；清单里的位置只是**同层基准**（排序保持原序），
 * 写出来是为了读得懂。跨包的两条边也由排序保证：
 * - `provideTheme()` / `provideLayout()` 要 `configForms`，`provideConversationUi()` 里的设置入口行给；
 * - `provideConversationUi()` 的侧栏要 `uiWorkspace`（`provideWorkspaceUi()`），输入区的 `CommandUiSlot`
 *   要 `remote.commands`（`provideCommandUi()`）。
 * @param features - 叠加在 framework 链上的清单变换（把连接指向别的宿主时用；应用本身不传）。
 * @returns provider 清单。
 */
export function appClientProviders(...features: ProviderFeature[]): ProviderEntry[] {
  return [
    // framework 链**一次装全**（连接 / 传输 / `Remote` / 渲染面 / locale …）。
    // **不要在这里再单独装链里的任何块**：`provide` 严格（同名再注册直接抛），
    // 而「链 + 补块 + `without(...)` 剔除」这套组合是重复注册的源头（`remote-transport` 就撞过）。
    // app 要改链里的某一行，用 `features` 传进来（`configure(ClientConnectionDefault, { origin })` 这类）。
    ...provideClientChain(...features),

    // 渲染面（`Theme` 注入 `configForms`、`Layout` 注入 `theme`：同一条边，由排序保证提供者在消费者前）：
    // - `provideTheme()`：主题服务；
    // - `provideLayout()`：链**不再**自带渲染面，布局要在这里装（漏装是"界面一片空白"，不是报错）。
    ...provideTheme(),
    ...provideLayout(),

    // 两个**跨域前置**：会话界面的侧栏骨架要 `uiWorkspace`（新建按钮走 `uiWorkspace.startSession()`），
    // 输入区要 `remote.commands`（`CommandUiSlot` 注入它）。装配顺序不靠位置，靠那两条 `inject` 边。
    ...provideWorkspaceUi(),
    ...provideCommandUi(),

    // 对话域的**浏览器半整装入口**：会话目录数据面、壳（`uiSession`）、未读标记、侧栏与主视图、输入区、
    // 旁支会话、交付物卡片、设置入口行与页面位置、权限面与批准 / 用户提问两个位置——行与行的先后在它内部。
    ...provideConversationUi(),

    // 附件上传运行时（`fileUpload`）：行的 home 在 upload 域，它装进会话界面的输入区。
    ...provideFileUploadUi(),

    // 后台任务的浏览器半：数据面（`jobs`，挂 `job` 那组 remote）+ 会话头部的任务列表
    // （`conversation.session.header.actions` 的 `job-list`）。宿主半 `provideJob()` 已在
    // `zephyr.provide.ts` 里（注册表 + `job_list` 一族工具行）；缺这一半时模型能起后台任务，
    // 界面上却看不见、也没法 kill。
    ...provideJobUi(),

    // 其它领域的会话内卡片。都挂在会话界面已经声明的位置上（`conversation.*` / `sidebarRight`）。
    ...provideSkillUi(),

    // timeline（上游实验包）的浏览器半：右栏页签（任务树）+ 输入区进度 dock + 工具卡。
    // 它注入 `ClientConnection` / `ConfigForms` / `Locale` / `SidebarRight` / `SidebarRightTabs` /
    // `Slots` / `SessionController`——全部由 client chain 与会话界面提供，所以排在这里。
    // **不装 `@deepseek-ai/dsh-client-ui-plugin-manager`**（插件市场页本部署没有）：那一格只是类型合并，
    // 唯一后果是本行的设置表单无处可去，其余全在。
    ...provideTimelineUi(),

    // 我们的会话扩展：模式 chip（composer 工具行左侧）+ 右栏模式面板；消息动作（编辑 / 重试）
    // + 对话管理页（`main` 的 conversations 键 + 侧栏面板列）。都注册在官方行已声明的位置上。
    ...provideSessionModeUi(),
    ...provideBetterSessionUi(),
    // Agent Teams 的浏览器半：模型选择那一行的「团队模式」开关（`conversation.input.model.options`）
    // + 团队消息卡（`conversation.chat.commandview` 的 `team`）+ 关闭确认（`shell.overlay`）。
    // 宿主半 `provideAgentTeam()` 已在 `zephyr.provide.ts` 里；两者缺一，模型选择里就看不到那个开关。
    ...provideAgentTeamUi(),
    // 桌面形态的内嵌浏览器面板（右栏一页）：网页容器由壳的主进程建，这里只是入口与地址栏。
    // 非桌面宿主里没有 `__DSH_BROWSER_PANE__`，正文退化成一块空占位（不报错）。
    ...provideDesktopPanelUi(),
  ];
}
