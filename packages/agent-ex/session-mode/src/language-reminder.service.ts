// 语言提醒：上一步模型输出（思考、回复正文、工具调用的描述性字段）非中文时，下一步 pre-step 注入一条提醒。
//
// - 检测是**纯函数** `detectNonChinese`：CJK 占比判定，样本 < 20 字符不判（样本不足宁可漏报）；
// - 注入挂 `agent/pre-step`（prepend）：读上一步输出 → 判违规 → 冷却 → 在 claimed 消息之后插一条 reminder；
// - 冷却按 agent 记上次提醒的步序（WeakMap），差 < 3 步不提醒（持续违规不刷屏）；
// - 开关按 agent（`setEnabled`），由 `SessionMode` 的 `installFor` 推生效值。
import type { Agent, ContentBlock } from "@morlay/dsh-agent/contract";
import { SessionLogOffset, type SessionEvent } from "@morlay/dsh-session/contract";
import { Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { LanguageReminder } from "@morlay/session-mode/contract";
import { AgentPreStep } from "./events.ts";
import { isRecord } from "./record.ts";
import { renderReminder, reminderMessage } from "./reminder.ts";

// 提醒消息的幂等键（只作身份；提醒本身每次都是新消息）。
const REMINDER_ID = "language-reminder";

// 冷却步数：两次提醒之间至少隔 3 步。
const COOLDOWN_STEPS = 3;

// 中文最少字数：一段文本里出现这么多汉字就算中文——中文里夹英文专名与代码不抵消它。
const MIN_CJK_CHARS = 5;

// 样本门槛：去掉代码与标点后，拉丁字母不足这么多就不判（样本不足宁可漏报）。
const MIN_LATIN = 20;

// 每步读日志的尾部窗口（条）：上一步的事件总在尾部；窗口里找不到 `step/end` 再退回全量读。
const TAIL_WINDOW = 500;

// 工具调用参数里算「描述性」的那几个字段（label 用字段名）。
const DESCRIPTIVE_FIELDS = ["description", "title", "prompt", "question"] as const;

// 一条待判样本：位置名（`thinking` / `回复` / 字段名）与文本。
export interface LanguageSample {
  readonly label: string;
  readonly text: string;
}

// CJK 与拉丁字母：空白、标点、数字一律不计（等价于「去空白与标点后统计」）。
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;
const LATIN = /[A-Za-z]/u;

// 代码类内容不进统计：反引号内的一律剥掉；含代码符号（路径、标识符、命令、URL 的 `/ . : _ - ( ) [ ] { } = < > " '` 等）
// 的 ASCII 词也剥掉——英文专名与代码夹在中文里是合法的，不该把一段话判成非中文。
const INLINE_CODE = /`[^`]*`/gu;
const CODE_SYMBOLS = /[\\/._:{}[\]()=<>"'`*#|&;+~^@$]/u;
const EDGE_PUNCTUATION = /^[,.?!;:'"()]+|[,.?!;:'"()]+$/gu;

// 剥掉代码类 token（自然语言词尾的句读先去掉再看剩下的有没有代码符号）。
function naturalLanguageOf(text: string): string {
  const stripped = text.replaceAll(INLINE_CODE, " ");
  return stripped
    .split(/\s+/u)
    .filter((token) => {
      const core = token.replace(EDGE_PUNCTUATION, "");
      return core.length > 0 && !CODE_SYMBOLS.test(core);
    })
    .join(" ");
}

// 这段文本算不算非中文：几乎没有中文（不足 MIN_CJK_CHARS 个汉字），且拉丁字母够长（≥ MIN_LATIN）。
function isNonChinese(text: string): boolean {
  let cjk = 0;
  let latin = 0;
  for (const char of naturalLanguageOf(text)) {
    if (CJK.test(char)) cjk += 1;
    else if (LATIN.test(char)) latin += 1;
  }
  return cjk < MIN_CJK_CHARS && latin >= MIN_LATIN;
}

/**
 * 检测：返回第一个非中文片段的 label；全中文或样本不足给 `undefined`。
 * @param samples - 待判片段（位置名 + 文本）。
 * @returns 第一个非中文片段的 label，或 `undefined`。
 */
export function detectNonChinese(samples: readonly LanguageSample[]): string | undefined {
  for (const sample of samples) {
    if (isNonChinese(sample.text)) return sample.label;
  }
  return undefined;
}

// 提醒正文（位置名已换进定稿文案）。
function reminderTextOf(label: string): string {
  // 极简（每次注入都耗 token）：语言要求 + 专有名词除外 + 不强行翻译，一句说完。
  return `刚才的 ${label} 不是中文。全程用中文（专有名词除外），不要强行翻译。`;
}

// 上一步（最近一个已结束的 step）的产出位置与 turn/step 坐标。
interface StepPosition {
  readonly turn: number;
  readonly step: number;
}

// 最近一个已结束的 step：`step/end` 给出它的坐标；没有就是 `undefined`（首个 step 之前）。
function lastCompletedStepOf(events: readonly SessionEvent[]): StepPosition | undefined {
  for (const event of events.toReversed()) {
    if (event.type !== "step/end") continue;
    return { turn: event.data.turn, step: event.data.step };
  }
  return undefined;
}

// 一个 `assistant/message` 的正文与思考块（思考块的 label 是 `thinking`）。
function messageSamplesOf(content: readonly ContentBlock[]): LanguageSample[] {
  const samples: LanguageSample[] = [];
  for (const block of content) {
    if (block.type === "reasoning") samples.push({ label: "thinking", text: block.text });
    else if (block.type === "text") samples.push({ label: "回复", text: block.text });
  }
  return samples;
}

// 一次工具调用参数里的描述性字段（`arguments` 是模型产出的原始 JSON 字符串）。
function toolCallSamplesOf(argumentsJson: string): LanguageSample[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(argumentsJson);
  } catch {
    return [];
  }
  if (!isRecord(parsed)) return [];
  const samples: LanguageSample[] = [];
  for (const field of DESCRIPTIVE_FIELDS) {
    const value = parsed[field];
    if (typeof value === "string") samples.push({ label: field, text: value });
  }
  return samples;
}

// 本会话自己的事件里读一段（只认 `isOwnSeq`：fork 继承来的父会话输出不算「上一步」）。
// 读日志走异步口（同步读口已弃用）。
async function ownEventsOf(agent: Agent, fromSeq?: SessionLogOffset): Promise<SessionEvent[]> {
  const events = await (fromSeq === undefined
    ? agent.session.readEvents()
    : agent.session.readEvents(fromSeq));
  return events.filter((event) => agent.session.isOwnSeq(event.seq));
}

// 上一步的输出片段：思考块、回复正文与工具调用的描述性字段（按事件顺序）。
//
// 先读尾部窗口（每步只读最近 `TAIL_WINDOW` 条，不扫全量日志）；窗口里找不到 `step/end`（超长的一步或
// 尚无步收尾）再退回全量读，行为与窗口化之前一致。
async function previousSamplesOf(agent: Agent): Promise<readonly LanguageSample[]> {
  const fromSeq = SessionLogOffset(Math.max(0, agent.session.seq - TAIL_WINDOW));
  let events = await ownEventsOf(agent, fromSeq);
  let last = lastCompletedStepOf(events);
  if (last === undefined && fromSeq > 0) {
    events = await ownEventsOf(agent);
    last = lastCompletedStepOf(events);
  }
  if (last === undefined) return [];
  const samples: LanguageSample[] = [];
  for (const event of events) {
    if (event.type === "assistant/message") {
      if (event.data.turn !== last.turn || event.data.step !== last.step) continue;
      samples.push(...messageSamplesOf(event.data.message.content));
      continue;
    }
    if (event.type === "tool/call") {
      if (event.data.turn !== last.turn || event.data.step !== last.step) continue;
      samples.push(...toolCallSamplesOf(event.data.arguments));
    }
  }
  return samples;
}

// 每个 agent 的步序与上次提醒的步序（冷却用）。
interface ReminderState {
  // 已经进过模型调用的步序（本 agent 的第几步）；被 reject 的 pre-step 不算。
  step: number;
  lastReminded: number | undefined;
}

@Injectable()
export class LanguageReminderDefault extends LanguageReminder implements OnInit {
  private readonly preStep$ = new AgentPreStep();

  // 关掉的会话（模式生效值为 false）：默认开，与 ContextAssembler 的 withoutInstructions 同形。
  private readonly disabled = new WeakSet<Agent>();

  private readonly states = new WeakMap<Agent, ReminderState>();

  setEnabled(agent: Agent, on: boolean): void {
    if (on) this.disabled.delete(agent);
    else this.disabled.add(agent);
  }

  onInit(_ctx: Context): void {
    // prepend：排在最外层，看得到别的行改过的消息表（insert 位置用 claimed 消息算）。
    this.preStep$.onWaterfall(
      async ({ agent, messages, signal }, next) => {
        const decision = await next();
        if (decision.kind !== "enter") return decision;
        const state = this.stateOf(agent);
        state.step += 1;
        if (this.disabled.has(agent)) return decision;
        const label = detectNonChinese(await previousSamplesOf(agent));
        if (label === undefined) return decision;
        signal.throwIfAborted();
        if (state.lastReminded !== undefined && state.step - state.lastReminded < COOLDOWN_STEPS) {
          return decision;
        }
        state.lastReminded = state.step;
        const text = renderReminder(reminderTextOf(label));
        // 位置：本步认领的用户消息**之后**（不是列表末尾）。
        const claimedEnd = decision.messages.findLastIndex((message) => messages.includes(message));
        return {
          ...decision,
          messages: decision.messages.toSpliced(
            claimedEnd + 1,
            0,
            reminderMessage(REMINDER_ID, text),
          ),
        };
      },
      { prepend: true },
    );
  }

  private stateOf(agent: Agent): ReminderState {
    const existing = this.states.get(agent);
    if (existing !== undefined) return existing;
    const created: ReminderState = { step: 0, lastReminded: undefined };
    this.states.set(agent, created);
    return created;
  }
}
