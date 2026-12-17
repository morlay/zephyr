// `session-mode` 组的形状：清单、生效态、全量目录、写面补丁、请求/响应体（TS 接口 + 对应的 zod schema）。
//
// 两份是**同一件事的两面**：接口是两端共用面（服务与视图读它），schema 是 wire 面（`@ApiRoute` 的 body / output、
// openapi 导出、严格解析都读它）。类型由接口给，schema 输出由 endpoint 的路由守卫与接口对齐。
import { z } from "zod";
import { ModeConfigSchema, SessionModeSessionSchema } from "./mode-config.ts";
import type { ModeConfig } from "./mode-config.ts";

// 模式可以改写的上游 policy 规则名（上游 waterfall 的事件名，不带前导斜杠）。名单封闭：写错的名字在装配期
// 就拒绝，而不是静默变成"没配"。
export const POLICY_NAMES = ["fs/write-intent", "fs/edit-intent", "fs/delete-intent"] as const;

export type PolicyName = (typeof POLICY_NAMES)[number];

// 三条 policy 的说明（面板与清单同源）。
export const POLICY_DESCRIPTIONS: Readonly<Record<PolicyName, string>> = {
  "fs/write-intent": "文件写入前的意图检查（CAS 安全网）。",
  "fs/edit-intent": "文件编辑前的意图检查（先读后改那条规则）。",
  "fs/delete-intent": "文件删除前的意图检查。",
};

// 一个模式对外的那部分：选择器要的名字与说明。
export interface SessionModeRow {
  readonly id: string;
  readonly name: string;
  readonly description?: string | undefined;
}

export interface SessionModeRoster {
  readonly default: string;
  readonly modes: readonly SessionModeRow[];
}

export type SessionModeSwitchKey =
  | "instructions"
  | "skills"
  | "runtimeContext"
  | "languageReminder";

export type SessionModeTriState = "allow" | "deny";

export interface SessionModeDirectoryEntry {
  readonly id: string;
  readonly description: string;
  readonly group?: string | undefined;
  readonly groupLabel?: string | undefined;
  // 模式默认下的判定（继承来的那档）。
  readonly fallback?: SessionModeTriState | "default" | undefined;
  // 这个会话显式覆盖成的判定；`null` 表示跟着默认。
  readonly override?: SessionModeTriState | null | undefined;
}

export interface SessionModeDirectory {
  readonly tools: readonly SessionModeDirectoryEntry[];
  readonly skills: readonly SessionModeDirectoryEntry[];
  readonly policies: readonly SessionModeDirectoryEntry[];
}

// 某个会话**当下生效**的一份（工具是运行期实际可见的集合）。
export interface SessionModeActiveState {
  readonly mode: { readonly id: string; readonly name: string; readonly description: string };
  readonly config: ModeConfig;
  // 这个会话覆盖了哪些字段（**字段级**子集：没有的字段跟模式默认）。
  readonly session?: SessionModeSession | undefined;
  readonly overriddenFields: readonly string[];
  readonly catalog: SessionModeDirectory;
  // 还能不能换模式（空白窗口）：面板据此把选择器画成只读。
  readonly editable: boolean;
  // 只有"另存为"出来的模式允许删除。
  readonly deletable: boolean;
}

// 一份字段级的会话覆盖（`SessionModeActiveState.session` 与 `PATCH .../overrides` 的请求体同形）。
export type SessionModeSession = z.output<typeof SessionModeSessionSchema>;

// 面板的写面：`null` = 清掉这一项的会话覆盖、回到模式默认。
export type SessionModePatch = Readonly<Record<string, unknown>>;

// 全局候选（工具名 / 技能名）：配置页与面板的名单字段用。
export interface SessionModeCatalogValue {
  readonly tools: readonly string[];
  readonly skills: readonly string[];
}

// 选中的模式 id：`PUT /sessions/{sessionId}/mode` 的请求体、`DELETE /modes/{modeId}` 的响应（会话回落的那个）。
export interface SessionModeSelection {
  readonly mode: string;
}

// `POST /modes` 的响应：新模式的位置（`Location` 头）与 id。
export interface SessionModeCreated {
  readonly id: string;
}

// —— wire 形状（zod）——

/** `SessionModeRow` 的 schema。 */
export const SessionModeRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
});

/** `SessionModeRoster` 的 schema（`GET /modes` 的响应）。 */
export const SessionModeRosterSchema = z.object({
  default: z.string(),
  modes: z.array(SessionModeRowSchema).readonly(),
});

const triStateSchema = z.enum(["allow", "deny"]);

/** `SessionModeDirectoryEntry` 的 schema。 */
export const SessionModeDirectoryEntrySchema = z.object({
  id: z.string(),
  description: z.string(),
  group: z.string().optional(),
  groupLabel: z.string().optional(),
  fallback: z.enum(["allow", "deny", "default"]).optional(),
  override: triStateSchema.nullable().optional(),
});

/** `SessionModeDirectory` 的 schema。 */
export const SessionModeDirectorySchema = z.object({
  tools: z.array(SessionModeDirectoryEntrySchema).readonly(),
  skills: z.array(SessionModeDirectoryEntrySchema).readonly(),
  policies: z.array(SessionModeDirectoryEntrySchema).readonly(),
});

/** `SessionModeActiveState` 的 schema（`GET` / 各写面路由的 200 响应）。 */
export const SessionModeActiveStateSchema = z.object({
  mode: z.object({ id: z.string(), name: z.string(), description: z.string() }),
  config: ModeConfigSchema,
  session: SessionModeSessionSchema.optional(),
  overriddenFields: z.array(z.string()).readonly(),
  catalog: SessionModeDirectorySchema,
  editable: z.boolean(),
  deletable: z.boolean(),
});

/** `SessionModePatch` 的 schema（`PATCH .../mode/overrides` 的请求体）。 */
export const SessionModePatchSchema = z.record(z.string(), z.unknown()).readonly();

/** `SessionModeCatalogValue` 的 schema（`GET /catalog` 的响应）。 */
export const SessionModeCatalogValueSchema = z.object({
  tools: z.array(z.string()).readonly(),
  skills: z.array(z.string()).readonly(),
});

/** `SessionModeSelection` 的 schema（切换的请求体与响应同形）。 */
export const SessionModeSelectionSchema = z.object({ mode: z.string() });

/** `SessionModeCreated` 的 schema（`POST /modes` 的 201 响应）。 */
export const SessionModeCreatedSchema = z.object({ id: z.string() });

/** `POST /modes` 的请求体：源会话 + 新模式的身份。 */
export const SessionModeCreateBodySchema = z.object({
  sessionId: z.string(),
  code: z.string(),
  name: z.string().optional(),
});

// `POST /modes` 的请求体形状。
export type SessionModeCreateBody = z.output<typeof SessionModeCreateBodySchema>;
