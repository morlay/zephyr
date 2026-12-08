// 两个组的 **wire 词汇别名**：宿主实现与客户端形态按这些名字取形状，名字是本仓的叫法。
//
// 为什么住这里：生成器只投影端点类本身，不产「别名」这一层——它产出的
// `permission-presets.endpoint.ts` / `user-questions.endpoint.ts` 直接写上游的原始类型名
// （`PermissionPresetSetRequest` / `PermissionSelection` / `ToolCallId`）。而消费方读的是
// `…SetRequest` / `…SetValue` / `…CallId` 这类**与组同名的语义名**，改名要连 wire 文档一起动。
//
// 形状一律从上游宿主面派生（`Parameters` / `ReturnType`），不手抄；`import type` 运行期零边。
import type { PermissionPresetService as PermissionPresetsHost } from "@deepseek-ai/dsh-permission-presets";
import type { UserQuestionService as UserQuestionsHost } from "@deepseek-ai/dsh-user-questions";

/** `permissionPresets/setPreset` 的请求（上游 `setPreset` 的第一个形参，wire 名 `request`）。 */
export type PermissionPresetsSetRequest = Parameters<PermissionPresetsHost["setPreset"]>[0];

/** `permissionPresets/setPreset` 的应答（上游 `setPreset` 的返回）。 */
export type PermissionPresetsSetValue = ReturnType<PermissionPresetsHost["setPreset"]>;

/**
 * `userQuestions` 的 `callId`（上游 `answer` 的第二个形参）。
 *
 * 生成物在端点面上写的是 `ToolCallId`，而它从 `@deepseek-ai/dsh-client-ui-chat/client` 取——那是一份浏览器半的
 * 出处。本别名把同一形状钉在上游 `dsh-user-questions` 的宿主面上，消费方因此不必引那两个包。
 */
export type UserQuestionsCallId = Parameters<UserQuestionsHost["answer"]>[1];
