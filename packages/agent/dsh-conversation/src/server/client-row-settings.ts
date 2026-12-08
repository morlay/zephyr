// 两条上游 client 行（`ui-chat` / `ui-settings-general`）在**宿主侧**的设置声明：命名空间、`Config` schema
// 与欢迎通知的预确认版本。`ClientRowSettingsDefaults` 只用它们做注册，不含别的语义。
//
// 为什么不 import 上游：这两个包是**浏览器半专属**的上游 UI 行（`dsh-client-ui-*`），宿主侧值引它们就把
// 渲染链（React / 槽位 / CSS）拖进宿主进程（`pnpm exec devkit audit` 的值面规则 1）；而上游这两样东西
// 没有非 client 出口——命名空间、`Config` 与 `WELCOME_NOTICE_VERSION` 都只出在包根与 `src/*.ts` 上。
//
// **与上游同步是这一份的固有义务**，不靠人记：`__tests__/client-settings-defaults.spec.ts` 把下面每个
// 字段的「类型 / 默认值 / volatile 标记」和两条常量都钉在上游那份上，上游一动用例就红。
// `z` 从**框架层的宿主出口**取，不直连上游包根：`@deepseek-ai/schemastery` 这个面在本仓的承载者是
// 框架层（`zephyr-ui` 已在占面），上层再直连就撞「上游包唯一化」判据。
import { z } from "@morlay/zephyr-app";

// ---------------------------------------------------------------------------
// `ui-chat`
//
// 出处：
// - 命名空间与字段默认值：`@deepseek-ai/dsh-client-ui-chat/src/chat-settings.ts`
//   （`CHAT_SETTINGS_NAMESPACE` / `TRANSCRIPT_VIEW_MODES` / `LEGACY_*` / `ChatSettingsFields`）；
// - `Config` 的形状（五个字段全部 `.volatile()`）与字段顺序：同包 `src/index.ts`。
// ---------------------------------------------------------------------------

/** `ui-chat` 命名空间（上游 `CHAT_SETTINGS_NAMESPACE` 的原值）。 */
export const CHAT_SETTINGS_NAMESPACE = "ui-chat";

/**
 * 上游 `ui-chat` 的 `Config` 在本包宿主侧的等价节点。
 *
 * `transcriptView` **故意不带默认值**：上游用 `.loose()` 让缺失与不认识的值都落到浏览器侧自己的默认
 * （`DEFAULT_TRANSCRIPT_VIEW_MODE`），而本部署在装配层把它配成 `verbose`。其余四项的默认值即上游
 * `ChatSettingsFields` 的 `.default(…)`。
 */
export const ChatSettingsConfig = z.object({
  transcriptView: z
    .union(["compact", "standard", "detailed", "verbose", "normal", "expanded"])
    .loose()
    .volatile(),
  collapseTiming: z.union(["completion", "next-input"]).default("completion").volatile(),
  foldedReplies: z.union(["all", "final"]).default("all").volatile(),
  performanceUsage: z.union(["compact", "detailed"]).default("detailed").volatile(),
  linkOpening: z.union(["sidebar", "new-tab"]).default("sidebar").volatile(),
});

// ---------------------------------------------------------------------------
// `ui-settings-general`
//
// 出处：`@deepseek-ai/dsh-client-ui-settings-general/src/index.ts`（`Config` = 一个 volatile 字符串字段）
// 与 `@deepseek-ai/dsh-client-ui-settings-models/src/onboarding-copy.ts`（命名空间与版本常量）。
// ---------------------------------------------------------------------------

/** 欢迎通知所在的设置命名空间（上游 `WELCOME_NOTICE_SETTINGS_NAMESPACE` 的原值）。 */
export const WELCOME_NOTICE_SETTINGS_NAMESPACE = "ui-settings-general";

/** 上游 `ui-settings-general` 的 `Config` 在本包宿主侧的等价节点（无默认值：未确认即无值）。 */
export const WelcomeNoticeConfig = z.object({
  welcomeNoticeVersion: z.string().volatile(),
});

/**
 * 当前要替用户预确认的欢迎通知版本（上游 `WELCOME_NOTICE_VERSION` 的原值）。
 *
 * 上游 `ui-settings-models` 的 `welcome-store` 用**精确相等**判「用户确认过当前文案」，所以这个值必须
 * 与上游那一条同源：上游 bump 时同步改这里，用例会先红。
 */
export const WELCOME_NOTICE_VERSION = "2026-09-28.1";
