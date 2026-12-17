// 模式配置的唯一模型：与 `<AppEnv.dataDir>/modes/<id>.toml` 同构，也是面板与 wire 上走的那一份。
// 字段全部必填（`defaultModel` 除外）：读进来的部分配置先归一到这个形状，下游才不会读到 `undefined`。
import { z } from "zod";

export type SessionModeRole = "main" | "subagent";

// 模式的默认模型；省略的字段跟 provider 默认（与全局 `agent-default-model` 同形状）。
export interface SessionModeModel {
  readonly provider: string;
  readonly model: string;
  readonly reasoningEffort?: string | undefined;
}

export interface SessionModePersona {
  readonly prefix: string;
  readonly suffix: string;
}

export interface ModeConfig {
  // 这个模式只允许挂哪些 agent preset；留空 = 不限制（选这个模式不换 preset）。
  readonly presetsOnly: readonly string[];
  readonly name: string;
  readonly description: string;
  readonly role: readonly SessionModeRole[];
  readonly persona: SessionModePersona;
  // 工具白名单；留空 = 不设收窄。
  readonly allowTools: readonly string[];
  // 工具黑名单：从上面那份里减掉（deny 优先）。
  readonly denyTools: readonly string[];
  readonly allowSkills: readonly string[];
  readonly denySkills: readonly string[];
  // 上游 policy 规则的生效白名单；留空 = 全部生效。
  readonly allowPolicies: readonly string[];
  readonly denyPolicies: readonly string[];
  // 是否要 instruction 类注入（官方工作区指令 + 通道的降级注入）。
  readonly instructions: boolean;
  // 是否要技能目录；不写就按工具名单推导（见 `derivedSkills`）。
  readonly skills: boolean;
  // 这个模式下要丢弃的 system prompt section（精确名，或以 `*` 结尾的前缀）。
  readonly dropSections: readonly string[];
  // 是否要动态快照（沙箱 / 审批策略）与时钟注入。
  readonly runtimeContext: boolean;
  // 模型输出非中文时下一步注入提醒；不写就跟着部署默认（`SessionModeDefault.Config.languageReminder`）。
  readonly languageReminder?: boolean | undefined;
  readonly defaultModel?: SessionModeModel | undefined;
}

// 一份模式定义 → 完整 `ModeConfig`：`skills` 缺省时由调用方按这份定义自己的工具名单推导（`derivedSkills`）。
// 面板与 `activeState` 都经它，于是下游读到的永远是解析后的布尔。
export function asModeConfig(
  mode: Omit<ModeConfig, "skills"> & { readonly skills?: boolean },
  skills: boolean,
): ModeConfig {
  return { ...mode, skills };
}

// `skills` 不写时的推导：起点是白名单（留空 = 全部工具，含 `skill`），减去黑名单，还留着 `skill` 就要目录。
export function derivedSkills(mode: Pick<ModeConfig, "allowTools" | "denyTools">): boolean {
  const allowed = mode.allowTools.length === 0 || mode.allowTools.includes("skill");
  return allowed && !mode.denyTools.includes("skill");
}

// —— wire 形状（zod）——
//
// `@ApiRoute` 的 body 与 output 收 zod schema。数组带 `.readonly()` 不是装饰：上面的接口里数组是
// `readonly T[]`，而编译期守卫要求 schema 输出与接口/签名**逐字段相等**（`readonly T[]` 推不回 `T[]`）。
// 可选键写 `.optional()`（zod 输出是 `?: T | undefined`），与接口里的 `?: T | undefined` 对齐。

/** 模式的 role 枚举（`SessionModeRole` 的 schema）。 */
export const SessionModeRoleSchema = z.enum(["main", "subagent"]);

const modelSchema = z.object({
  provider: z.string(),
  model: z.string(),
  reasoningEffort: z.string().optional(),
});

const modeConfigFields = {
  presetsOnly: z.array(z.string()).readonly(),
  name: z.string(),
  description: z.string(),
  role: z.array(SessionModeRoleSchema).readonly(),
  persona: z.object({ prefix: z.string(), suffix: z.string() }),
  allowTools: z.array(z.string()).readonly(),
  denyTools: z.array(z.string()).readonly(),
  allowSkills: z.array(z.string()).readonly(),
  denySkills: z.array(z.string()).readonly(),
  allowPolicies: z.array(z.string()).readonly(),
  denyPolicies: z.array(z.string()).readonly(),
  instructions: z.boolean(),
  skills: z.boolean(),
  dropSections: z.array(z.string()).readonly(),
  runtimeContext: z.boolean(),
  languageReminder: z.boolean().optional(),
  defaultModel: modelSchema.optional(),
};

/** 一份完整的模式配置（`ModeConfig` 的 schema）：面板写面（`PUT .../overrides` / `PUT .../defaults`）的请求体与响应共用。 */
export const ModeConfigSchema = z.object(modeConfigFields);

/** 一份字段级的会话覆盖（`Readonly<Partial<ModeConfig>>` 的 schema）：`GET .../mode` 的 `session` 那一格。 */
export const SessionModeSessionSchema = z.object(modeConfigFields).partial();
