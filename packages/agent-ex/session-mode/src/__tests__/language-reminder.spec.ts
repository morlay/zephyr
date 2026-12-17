// 语言提醒：检测纯函数、真装配注入（thinking / 回复正文 / 工具调用的描述性字段）、冷却 3 步、开关
// （部署默认 / 模式覆盖 / 会话覆盖）。
import { ToolCallId } from "@morlay/dsh-agent/server";
import { createMessage } from "@morlay/dsh-agent";
import type { Agent, ContentBlock, UserMessage } from "@morlay/dsh-agent/contract";
import { SessionId } from "@morlay/dsh-session/contract";
import { createUserMessage } from "@deepseek-ai/dsh-llm";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import { detectNonChinese } from "@morlay/session-mode";
import type { ModeConfig } from "@morlay/session-mode/contract";
import type { PreStepDecision } from "../events.ts";
import { isRecord } from "../record.ts";
import type { TestContext } from "./support/context.ts";
import { dispatchPreStep } from "./support/pre-step.ts";
import { mountSessionModeApp } from "./support/mount-app.ts";

const REMINDER_ID = "language-reminder";

function modeOf(name: string, overrides: Partial<ModeConfig> = {}): ModeConfig {
  return {
    presetsOnly: [],
    name,
    description: "",
    role: ["main"],
    persona: { prefix: "", suffix: "" },
    allowTools: [],
    denyTools: [],
    allowSkills: [],
    denySkills: [],
    allowPolicies: [],
    denyPolicies: [],
    instructions: true,
    skills: true,
    dropSections: [],
    runtimeContext: true,
    ...overrides,
  };
}

function prompt(text: string): UserMessage {
  return createUserMessage({ content: [{ type: "text", text }], source: { kind: "user" } });
}

// 一步已结束的输出：thinking（reasoning 块）、回复正文、以及一次工具调用的描述性参数。
function appendStep(
  agent: Agent,
  input: { readonly reasoning?: string; readonly text?: string; readonly description?: string },
  turn = 1,
  step = 1,
): void {
  agent.session.append("step/start", { turn, step });
  const content: ContentBlock[] = [];
  if (input.reasoning !== undefined) content.push({ type: "reasoning", text: input.reasoning });
  if (input.text !== undefined) content.push({ type: "text", text: input.text });
  agent.session.append(
    "assistant/message",
    {
      turn,
      step,
      message: createMessage({
        role: "assistant",
        content,
        source: { kind: "model", provider: "fixture", model: "fixture" },
      }),
      stream: [],
    },
    { surfaceOp: "append" },
  );
  if (input.description !== undefined) {
    agent.session.append(
      "tool/call",
      {
        turn,
        step,
        callId: ToolCallId(`call-${String(step)}`),
        name: "subagent",
        arguments: JSON.stringify({
          description: input.description,
          prompt: "做这件事。",
        }),
      },
    );
  }
  agent.session.append("step/end", { turn, step });
}

interface MountOptions {
  // 部署级默认（`SessionModeDefault.Config.languageReminder`），不写就是默认开。
  readonly deploymentDefault?: boolean;
  // 模式字段覆盖。
  readonly mode?: Partial<ModeConfig>;
}

async function mount(options: MountOptions = {}) {
  const { app, ctx } = await mountSessionModeApp({
    systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
    modes: {
      default: "coding",
      modes: { coding: modeOf("编码模式", options.mode) },
      ...(options.deploymentDefault === undefined
        ? {}
        : { languageReminder: options.deploymentDefault }),
    },
  });
  onTestFinished(() => app.dispose());
  const { agent } = await ctx.agents.create({
    sessionId: SessionId(`language-reminder-${String(Math.random())}`),
  });
  return { ctx, agent };
}

async function runStep(
  ctx: TestContext,
  agent: Agent,
  input: UserMessage[] = [prompt("任务")],
): Promise<UserMessage[]> {
  const decision = await dispatchPreStep(
    ctx,
    {
      agent,
      messages: input,
      turn: 1,
      step: 1,
      signal: new AbortController().signal,
      modelSelection: { provider: "fixture", model: "fixture" },
    },
    async (): Promise<PreStepDecision> => ({ kind: "enter", messages: input }),
  );
  return decision.kind === "enter" ? decision.messages : [];
}

function reminderIdOf(message: UserMessage): string | undefined {
  const source: unknown = message.source;
  if (!isRecord(source)) return undefined;
  if (source["kind"] !== "context-assembler") return undefined;
  return typeof source["id"] === "string" ? source["id"] : undefined;
}

function reminderTextOf(messages: readonly UserMessage[]): string | undefined {
  const message = messages.find((candidate) => reminderIdOf(candidate) === REMINDER_ID);
  if (message === undefined) return undefined;
  return message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
}

describe("detectNonChinese：纯函数", () => {
  test("中文不判", () => {
    expect(
      detectNonChinese([{ label: "回复", text: "我已经读完了配置文件，接下来会更新实现并补上测试。" }]),
    ).toBeUndefined();
  });

  test("英文判，label 是第一个违规片段", () => {
    expect(
      detectNonChinese([
        { label: "thinking", text: "Let me think carefully about the next steps for this task." },
      ]),
    ).toBe("thinking");
    expect(
      detectNonChinese([
        { label: "thinking", text: "中文足够多的思考内容，不会在这里被判定为非中文。" },
        { label: "回复", text: "This reply is written entirely in English for the test." },
      ]),
    ).toBe("回复");
  });

  test("样本不足（CJK + 拉丁字母 < 20）不判", () => {
    expect(detectNonChinese([{ label: "title", text: "open file" }])).toBeUndefined();
  });

  test("中文里夹英文专名与代码不判（不因一点英文就提醒）", () => {
    expect(
      detectNonChinese([
        {
          label: "回复",
          text: "用 write 工具覆盖文件内容，然后跑 pnpm exec vitest run packages/agent-ex/session-mode。",
        },
      ]),
    ).toBeUndefined();
    expect(
      detectNonChinese([
        { label: "thinking", text: "我看下 `language-reminder.service.ts` 里的 detectNonChinese 实现。" },
      ]),
    ).toBeUndefined();
  });

  test("判据边界：中文不足 5 字且拉丁字母 ≥ 20 才判", () => {
    // 6 个汉字 + 26 个拉丁字母：有中文就算中文（英文再多也不判）。
    expect(
      detectNonChinese([{ label: "回复", text: "中文中文中文abcdefghijklmnopqrstuvwxyz" }]),
    ).toBeUndefined();
    // 1 个汉字 + 20 个拉丁字母：中文不足门槛，按英文判。
    expect(detectNonChinese([{ label: "回复", text: "好 abcdefghijklmnopqrst" }])).toBe("回复");
  });

  test("纯代码 / 命令片段不判（英文专名与代码合法）", () => {
    expect(
      detectNonChinese([
        { label: "description", text: "pnpm exec vitest run packages/agent-ex/session-rdb" },
      ]),
    ).toBeUndefined();
    expect(
      detectNonChinese([
        { label: "description", text: "`const a = await tools.read({ file_path })`" },
      ]),
    ).toBeUndefined();
  });

  test("样本门槛：19 个拉丁字母不判，20 个判", () => {
    expect(detectNonChinese([{ label: "title", text: "abcdefghijklmnopqrs" }])).toBeUndefined();
    expect(detectNonChinese([{ label: "title", text: "abcdefghijklmnopqrst" }])).toBe("title");
  });
});

describe("真装配：上一步输出非中文 → 下一步 pre-step 注入一条提醒", () => {
  test("英文 thinking → 位置是 thinking，紧随 claimed 消息之后", async () => {
    const { ctx, agent } = await mount();
    appendStep(agent, {
      reasoning: "Let me think carefully about the next steps for this task.",
      text: "已经处理好了。",
    });

    const messages = await runStep(ctx, agent);
    expect(messages).toHaveLength(2);
    expect(messages[0]?.source.kind).toBe("user");
    expect(reminderIdOf(messages[1]!)).toBe(REMINDER_ID);
    const text = reminderTextOf(messages) ?? "";
    expect(text).toMatch(/^<system-reminder>\n/);
    expect(text).toContain(
      "刚才的 thinking 不是中文。全程用中文（专有名词除外），不要强行翻译。",
    );
  });

  test("英文工具调用参数（description）→ 位置是字段名", async () => {
    const { ctx, agent } = await mount();
    appendStep(agent, {
      text: "完成。",
      description: "Inspect the repository layout and list every configuration file.",
    });

    const text = reminderTextOf(await runStep(ctx, agent)) ?? "";
    expect(text).toContain("刚才的 description 不是中文。");
  });

  test("中文输出（违规没有出现）不注入", async () => {
    const { ctx, agent } = await mount();
    appendStep(agent, {
      reasoning: "我先看一下配置文件，再改实现并补测试。",
      text: "已经全部处理好了，下一步跑测试验证。",
    });

    const messages = await runStep(ctx, agent);
    expect(messages).toHaveLength(1);
  });
});

describe("冷却：同一会话 3 步内不重复提醒", () => {
  test("第 1 步提醒，第 2 / 3 步静默，第 4 步再提醒", async () => {
    const { ctx, agent } = await mount();
    appendStep(agent, {
      reasoning: "Let me think carefully about the next steps for this task.",
    });

    expect(reminderTextOf(await runStep(ctx, agent))).toBeDefined();
    expect(reminderTextOf(await runStep(ctx, agent))).toBeUndefined();
    expect(reminderTextOf(await runStep(ctx, agent))).toBeUndefined();
    expect(reminderTextOf(await runStep(ctx, agent))).toBeDefined();
  });
});

describe("开关：模式覆盖 ?? 部署默认，会话覆盖改它", () => {
  test("模式字段关掉 → 不注入", async () => {
    const { ctx, agent } = await mount({ mode: { languageReminder: false } });
    appendStep(agent, { reasoning: "Let me think carefully about the next steps for this task." });
    expect(reminderTextOf(await runStep(ctx, agent))).toBeUndefined();
  });

  test("部署默认关、模式显式开 → 注入", async () => {
    const { ctx, agent } = await mount({
      deploymentDefault: false,
      mode: { languageReminder: true },
    });
    appendStep(agent, { reasoning: "Let me think carefully about the next steps for this task." });
    expect(reminderTextOf(await runStep(ctx, agent))).toBeDefined();
  });

  test("部署默认关、模式不写 → 不注入", async () => {
    const { ctx, agent } = await mount({ deploymentDefault: false });
    appendStep(agent, { reasoning: "Let me think carefully about the next steps for this task." });
    expect(reminderTextOf(await runStep(ctx, agent))).toBeUndefined();
  });

  test("会话覆盖（setSwitches / setModePatch）能改它：关掉不注入、打开再注入", async () => {
    const { ctx, agent } = await mount();
    const sessionId = agent.session.id;

    const off = await ctx.sessionModes.setSwitches(sessionId, { languageReminder: false });
    expect(off?.config.languageReminder).toBe(false);
    appendStep(agent, { reasoning: "Let me think carefully about the next steps for this task." });
    expect(reminderTextOf(await runStep(ctx, agent))).toBeUndefined();

    const on = await ctx.sessionModes.setSwitches(sessionId, { languageReminder: true });
    expect(on?.config.languageReminder).toBe(true);
    expect(reminderTextOf(await runStep(ctx, agent))).toBeDefined();

    const patched = await ctx.sessionModes.setModePatch(sessionId, { languageReminder: false });
    expect(patched?.config.languageReminder).toBe(false);
    expect(reminderTextOf(await runStep(ctx, agent))).toBeUndefined();
  });
});
