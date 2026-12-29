// notifications 的**宿主半**（`@morlay/notifications/server`）：**只出服务相关的**——wire 端点实现（REST）
// 与挂起审批句柄的枚举 / 结算（通知服务用它做决定与对账）。
//
// 规范：`server/` = `endpoint/` 契约的宿主实现 + 同进程端口实现 + `provideXxx`。默认实现与它们依赖的纯函数/
// 纯数据在包根（与 `dsh-workspace` / `dsh-skill` 同形）；浏览器半在 `./ui`。

// `../endpoint/` 契约（`@ApiGroup`）的宿主实现：`onInit` 里 `ApiRouter.attach`。
export { NotificationsEndpointDefault } from "./notifications.endpoint.ts";

// 挂起审批请求的句柄（身份 + 可读信息 + 结算）：通知服务据此配对条目并结算网关里那条挂起请求。
export { pendingApprovalHandles, type PendingApprovalHandle } from "./approval-settlement.ts";
