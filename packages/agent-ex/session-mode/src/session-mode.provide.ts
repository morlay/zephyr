// 宿主半的**唯一装配入口**：上下文装配 + 模式本体 + 工具说明 + REST 端点行（`/api/session-mode/v1`）。
//
// 只做 headless（不对外暴露 wire）的部署用 `provideSessionMode(without(SessionModeEndpointDefault))` 剔掉端点行。
//
// 顺序有语义：装配瀑布按注册顺序嵌套（先注册的是外层），通道在外层把非 `keep` 的 section 降级成 reminder。
// 收口要挡在它内层——它负责把"这个会话看不见的 section"（工具说明、MCP 指令、dropSections）先滤掉，
// 否则那些内容会被通道降级成 reminder 照样送出去。
import { provide } from "@morlay/zephyr";
import { provideContextAssembler } from "./context-assembler.provide.ts";
import { SessionModeDefault } from "./session-mode.service.ts";
import { SessionScopeDefault } from "./session-scope.service.ts";
import { SessionModeEndpointDefault } from "@morlay/session-mode/server";
import { ToolGuidance } from "./tool-guidance.service.ts";
import { LanguageReminderDefault } from "./language-reminder.service.ts";
import { ScopedAgentRequest } from "./per-agent-rows.ts";

/**
 * 通道 → 收口 → 工具说明 → 语言提醒 → 模式本体 → `/api/session-mode/v1` 的 REST 端点行。
 *
 * 端点行实现契约（`SessionModeEndpoint` 的 `@ApiGroup`）并在自己的 `onInit` 里 `ApiRouter.attach`：
 * 于是装配里要有 `provideApiGroups()`（`provideFrameworkHost()` 与 dsh bundle 的 `providers()` 都带上了）。
 * headless 部署剔掉它：`provideSessionMode(without(SessionModeEndpointDefault))`。
 *
 * **不含存储域行**：域令牌 `DomainFacility` 由装配面装（`provideStorage` + 一个后端行）。模式本体的注入是
 * `inject.optional(DomainFacility)`，所以这一面在存储缺席时照样起得来——只是会话覆盖不落盘。
 */
export const provideSessionMode = provide([
  ...provideContextAssembler(),
  SessionScopeDefault,
  // 常驻签名块：一条幂等的按步 `<system-reminder>`（常驻组 TS 签名 + 按需组清单）。
  ToolGuidance,
  // 语言提醒：上一步输出非中文时下一步注入一条提醒（开关由模式生效值推给它）。
  LanguageReminderDefault,
  SessionModeDefault,
  // 按 agent 装配的那一行（每个 agent 的 scope 各一份）：这个 agent 的默认模型兜底。
  ScopedAgentRequest,
  // `/api/session-mode/v1` 的 REST 端点行在最后：它读上面那几行提供的面。
  SessionModeEndpointDefault,
]);
