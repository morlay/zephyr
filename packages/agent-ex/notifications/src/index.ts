// notifications 的包根：契约 + 默认实现 + 装配模块（**不导出 default**）。
//
// 本包是统一消息中心的宿主半：异步 `ask_user_question`（立即 pending）、通知索引与回答回投。
export * from "./notifications-store.ts";
export * from "./notifications.service.ts";
export * from "./ask-user.tool.ts";
export * from "./notifications-bridge.service.ts";
export * from "./notifications.provide.ts";
