# @morlay/notifications

统一消息中心的宿主半：把模型面的 `ask_user_question` 换成**异步**工具（立即返回 pending），用户答案在通知中心之后回到原会话——不再被 `run_code` 的 120 秒执行超时截断（见[统一消息中心](./.agents/designs/20261229-统一消息中心.md)）。

## 安装

1. `pnpm add @morlay/notifications`。
2. 装配里剔掉原装提问工具：`providePermission(without(ToolAskUser))`——两个同名工具不能同时注册。

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideNotifications } from "@morlay/notifications";

await bootstrapApplication({ providers: [...provideNotifications()] });
```

## 配置

- **存储** _可选_：装配有 `StorageDomain` 时通知条目（提问与审批同表）落 `notifications` 域的 `items` 表（域 `version: 2` + `compatibleVersions: [1]`，v1 的旧记录照读、按提问解）；没有就只在内存（重启丢失、不能跨会话）。
- **工作区** _可选_：装配有 `WorkspaceRegistry` 时宿主按会话解析出 `workspaceId` / `workspaceTitle` 写进条目（面板据此分组）；没有就留空、面板归「其他」。
- **`timeout` 参数位** _保留_：新工具 schema 带它只为让上游 `userQuestions` 投影把 `ask_user_question` 判成 timed（复用投影与 `answer`），当前不启用。

## 出口

- **`.`** _包根_：实现（`NotificationsDefault` / `NotificationStore` / `AskUserTool` / `CloseUserQuestionsTool` / `NotificationsBridge`）与装配 `provideNotifications`。
- **`./contract`**：通知中心的端口与词汇（浏览器半与测试从这里取；包根不转出）。
- **`./endpoint`**：`/api/notifications/v1` 的 REST 契约（`NotificationsEndpoint`：`list` / `answer` / `ignore` / `close` / `read` / `decide`）与 wire 形状（`NotificationItem`（`kind` 判别：提问 / 审批）/ `NotificationsListValue`（`{ items }`）/ `ApprovalDecisionBody`）。
- **`./server`**：宿主端点行 `NotificationsEndpointDefault`（`provideNotifications()` 已装；headless 可 `provideNotifications(without(NotificationsEndpointDefault))` 剔掉）。
- **`./ui`**：浏览器半（`provideNotificationsUi()`：左侧边栏「通知」面板（一条 `items` 列表按 `kind` 分支渲染、按条目自带的工作区分组）、问卷表单、未读计数、审批决定入口、浏览器/桌面系统通知）与调用面 `NotificationsApi`。

## 兼容性与要求

1. 装配要 `userQuestions`（`@morlay/dsh-permission`）与 `agents`（`@morlay/dsh-agent`）；工具是 `@AgentScoped()` + `@Tool(defineTool(...))` 的两条行（`ask_user_question` 与 `close_user_questions` 各一行），注册落在该 agent 自己的工具层。
2. 回答投递复用上游 `userQuestions.answer`：原会话 live 时直接投（写成用户消息并 `agent.steer`）；不 live 时排队，`agent/created`（resume）补投。
3. 用户直接新输入（`session/event` 的 `user/message`）→ 该会话待答问题按跳过 settle。
4. 审批条目：`approval/asked`（会话事件）落一条待批条目、`approval/decided` 结算（会话卡应答 / 取消 / 不可用都走它），行 `onInit` 与每次 `list` 之前与网关挂起项对账（挂起已不在的标 `expired`）。决定走 `POST /items/{itemId}/decide`（体 `{ decision }`）：宿主把那条挂起的 `approval/request` 结算成 `allowed-once` 或 `rejected`——挂起项消失、会话日志写 `approval/decided`、条目转 `approved` / `rejected` 并已读。结算走网关（`pendingApprovalHandles` 按运行期形状调上游 gateway 的挂起表与结算方法；上游没有公开的宿主侧结算面）。
5. 上游版本：`node -p "require('./package.json').engines.dsh"` 给出的范围必须满足。

## 链接

- 维护者看[扩展层规则](../AGENTS.md)；设计与取舍在[本包记录树](./.agents/)。
- 许可：[MIT](../../../LICENSE)。
