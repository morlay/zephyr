// 用量回报的形状（`GET /usage` 的 200 响应，也是 `SessionRdbStore.usageReport` 的返回）。
//
// 为什么在最底层：数据面（`data/store/stats-report.ts` 的聚合）与 wire 面（`endpoint`）报的是**同一份**
// 数值形状——两层各写一份就等于两处转换点，中间只能用断言抹平。形状一个 home 在这里，两层共用。
import { z } from "zod";

export interface SessionUsageTokenTotals {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly reasoningTokens: number;
  readonly totalTokens: number;
}

export interface SessionUsageActivityTotals {
  readonly turns: number;
  readonly steps: number;
  readonly userInputs: number;
  readonly toolCalls: number;
}

export interface SessionUsageTotals extends SessionUsageTokenTotals, SessionUsageActivityTotals {}

// 一天 × 一个模型 × 是否子代理 的用量桶（只有 token 用量：活动计数没有模型归属）。
export interface SessionUsageBucket extends SessionUsageTokenTotals {
  readonly day: string;
  readonly provider: string | null;
  readonly model: string | null;
  readonly subagent: boolean;
}

// 一条会话的用量行（token + 活动）。
export interface SessionUsageSessionRow extends SessionUsageTotals {
  readonly sessionId: string;
  readonly title: string | null;
  readonly subagent: boolean;
  readonly archived: boolean;
}

// 一次统计请求的完整回报：总量 / 其中子代理 / 人类、按天 × 模型的桶、按会话的行。
export interface SessionUsageValue {
  readonly totals: SessionUsageTotals;
  readonly subagent: SessionUsageTotals;
  readonly human: SessionUsageTotals;
  readonly buckets: readonly SessionUsageBucket[];
  readonly sessions: readonly SessionUsageSessionRow[];
}

// —— wire 形状（zod）——

/** 一份 token 合计。 */
const SessionUsageTokenTotalsSchema = z.object({
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  reasoningTokens: z.number(),
  totalTokens: z.number(),
});

/** 一份活动合计。 */
const SessionUsageActivityTotalsSchema = z.object({
  turns: z.number(),
  steps: z.number(),
  userInputs: z.number(),
  toolCalls: z.number(),
});

/** `SessionUsageTotals` 的 schema。 */
export const SessionUsageTotalsSchema = SessionUsageTokenTotalsSchema.extend(
  SessionUsageActivityTotalsSchema.shape,
);

/** `SessionUsageBucket` 的 schema。 */
export const SessionUsageBucketSchema = SessionUsageTokenTotalsSchema.extend({
  day: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  subagent: z.boolean(),
});

/** `SessionUsageSessionRow` 的 schema。 */
export const SessionUsageSessionRowSchema = SessionUsageTotalsSchema.extend({
  sessionId: z.string(),
  title: z.string().nullable(),
  subagent: z.boolean(),
  archived: z.boolean(),
});

/** `SessionUsageValue` 的 schema（`GET /usage` 的 200 响应）。 */
export const SessionUsageValueSchema = z.object({
  totals: SessionUsageTotalsSchema,
  subagent: SessionUsageTotalsSchema,
  human: SessionUsageTotalsSchema,
  buckets: z.array(SessionUsageBucketSchema).readonly(),
  sessions: z.array(SessionUsageSessionRowSchema).readonly(),
});
