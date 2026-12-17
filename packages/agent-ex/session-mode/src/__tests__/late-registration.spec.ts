// 注册项**晚于 `apply`** 出现时，目录与 deny 都要跟上（团队工具就是这么来的）。
//
// 症状：会话模式面板里看不到 `team_task_create` 那一套，而且手写 deny 也关不掉。
// 根因：`apply()` 在 `AgentCreated` 时把注册项快照了两次（`catalogs` 与 `face.known`），而团队工具是
// **按成员资格动态注册**的，晚于 `apply`。
//
// 修法（关键判据）：把晚到的名字**并进**快照，不是「用最新可见集替换」——
// `registrations.getAll(agent)` 是 `visible(scope)` 的结果（**已经被 restrict 收窄过**），
// 拿它替换 known 会让 known 单调变小、工具面塌掉（上一版雪崩的形状）。
//
// 这里用真 app、真注册表、真 pre-step；「成员资格变化」用工具的公开注册口复现那个**时机**。
import type { Agent } from "@morlay/dsh-agent/contract";
import { ToolCallId } from "@morlay/dsh-agent/server";
import { assembleContextFor, defineTool } from "@morlay/dsh-agent";
import { SessionId } from "@morlay/dsh-session/contract";
import { Injectable } from "@morlay/zephyr";
import type { ModeConfig } from "@morlay/session-mode/contract";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import { ContextAssembler, type AssemblerEntries } from "../contract/context-assembler.contract.ts";
import type { PreStepDecision } from "../events.ts";
import type { TestContext } from "./support/context.ts";
import { mountSessionModeApp } from "./support/mount-app.ts";
import { agentScopeOf } from "../agent-scope.ts";
import { installPtcSection } from "./support/fake-ptc-root.ts";
import { dispatchPreStep } from "./support/pre-step.ts";

// 团队那一套工具名：它们的共同点是「成员资格变化之后才出现」。
const TEAM_TOOLS = [
  "send_message",
  "list_agents",
  "wait_agent",
  "interrupt_agent",
  "team_task_create",
  "team_task_get",
  "team_task_list",
  "team_task_update",
] as const;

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

const MODES: Record<string, ModeConfig> = {
  // 不设收窄：目录与并集的判据都在这个模式下看。
  nothing: modeOf("无名单模式"),
  // 黑名单点名一件**已存在**的工具：它必须关掉，但目录里还要留着（面板能勾回来）。
  denyExisting: modeOf("排除已有工具模式", { denyTools: ["ask_user_question"] }),
  // 黑名单点名一件**晚注册**的团队工具：成员资格变化之后必须真关掉。
  denyTeam: modeOf("排除团队任务模式", { denyTools: ["team_task_create"] }),
  // 白名单模式：并集不能变成「全放行」。
  narrow: modeOf("窄模式", { allowTools: ["ask_user_question"] }),
};

function fixtureTool(toolName: string) {
  return defineTool({
    name: toolName,
    description: `上游对 ${toolName} 的说明。`,
    parameters: {},
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: value }],
    },
    execute: async () => "ok",
  });
}

async function mount() {
  @Injectable({ name: "contextAssembler" })
  class RecordingAssembler extends ContextAssembler {
    override replaceSection(): () => void {
      return () => undefined;
    }

    override suppressSection(): () => void {
      return () => undefined;
    }

    override isSuppressed(): boolean {
      return false;
    }

    override replacement(): string | undefined {
      return undefined;
    }

    override setInstructions(): void {
      return undefined;
    }

    override collect(): AssemblerEntries {
      return new Map();
    }

    override sync(): void {
      return undefined;
    }
  }
  const { app, ctx } = await mountSessionModeApp({
    systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
    assembler: RecordingAssembler,
    channel: false,
    guidance: false,
    modes: { default: "nothing", modes: MODES },
  });
  onTestFinished(() => app.dispose());

  // host 平面先装两件工具：一件当白名单的「留」，一件给「deny 已存在的工具」当靶子。
  await ctx.plugin(
    Object.assign(
      (inner: TestContext) => {
        inner.tools.register(fixtureTool("ask_user_question"));
        inner.tools.register(fixtureTool("web_search"));
      },
      { inject: ["tools"] },
    ),
  );

  const agent = async (id: string): Promise<Agent> => {
    const created = (
      await ctx.agents.create({
        sessionId: SessionId(`session-mode-late-${id}-${String(Math.random())}`),
      })
    ).agent;
    // PTC 根（判据 section `tools:ptc-only`）：按需组这些规则只在 PTC 下生效。
    installPtcSection(agentScopeOf(created));
    return created;
  };

  // 「成员资格变化」：这一套工具在 `apply` 之后才出现（上游团队工具行就是在这个时机装上它们的）。
  const enableTeam = (): void => {
    for (const name of TEAM_TOOLS) ctx.tools.register(fixtureTool(name));
  };

  return { ctx, agent, enableTeam };
}

function apply(ctx: TestContext, agent: Agent, modeId: string): void {
  ctx.sessionModes.applyTo(agent, modeId, { record: false });
}

// 走一步真的 pre-step：这是「晚注册的名字并进来」的检查点。
async function step(ctx: TestContext, agent: Agent): Promise<void> {
  await dispatchPreStep(
    ctx,
    {
      agent,
      messages: [],
      turn: 1,
      step: 1,
      signal: new AbortController().signal,
      modelSelection: { provider: "fixture", model: "fixture" },
    },
    async (): Promise<PreStepDecision> => ({ kind: "enter", messages: [] }),
  );
}

// 这个 agent 此刻**看得见**的注册项（`registrations.getAll` 是可见集：被 deny 的会少）。
function visibleNames(ctx: TestContext, agent: Agent): string[] {
  return ctx.tools.registrations.getAll(agent).map((tool) => tool.name);
}

// 程序化调用（批量形状）：放行按需组要经 `describe_tool({ group })` 走真调用。
async function callTool(
  ctx: TestContext,
  agent: Agent,
  name: string,
  callId: string,
  args: Readonly<Record<string, unknown>> = {},
) {
  const batch = await ctx.tools.execute({
    calls: [{ type: "tool-call", id: ToolCallId(callId), name, arguments: JSON.stringify(args) }],
    agent,
    signal: new AbortController().signal,
  });
  const result = batch.results[0]?.result;
  return { error: result !== undefined && "error" in result ? result.error : undefined };
}

async function catalogNames(ctx: TestContext, agent: Agent): Promise<string[]> {
  const state = await ctx.sessionModes.activeState(agent.session.id);
  return (state?.catalog.tools ?? []).map((tool) => tool.id);
}

describe("判据①：getAll 是可见集，装好 restrict 之后比 apply 那一刻少", () => {
  test("deny 一件已存在的工具之后，getAll(agent) 少一条（这就是不能用它替换 known 的原因）", async () => {
    const { ctx, agent } = await mount();
    const session = await agent("visible");
    const before = visibleNames(ctx, session).length;

    apply(ctx, session, "denyExisting");
    // 收窄在 `tools` 的 inject 回调里装：走一步装配等它生效。
    await ctx.systemPrompt.assemble(assembleContextFor(session));

    const after = visibleNames(ctx, session);
    expect(after).not.toContain("ask_user_question");
    expect(after.length).toBe(before - 1);
  });
});

describe("判据②：晚注册的团队工具进得了目录", () => {
  test("apply 之后注册团队那套 → 一次 pre-step 之后 catalog 里有它们", async () => {
    const { ctx, agent, enableTeam } = await mount();
    const session = await agent("catalog");
    apply(ctx, session, "nothing");
    await ctx.systemPrompt.assemble(assembleContextFor(session));
    expect(await catalogNames(ctx, session)).not.toContain("team_task_create");

    enableTeam();
    await step(ctx, session);

    const names = await catalogNames(ctx, session);
    expect(names).toContain("team_task_create");
    expect(names).toContain("send_message");
    expect(names).toContain("list_agents");

    // 面板目录的分组与模型面同源：同前缀 ≥ 2 的 `team_task_*` 归到组 `team`（组标题同组名）。
    const state = await ctx.sessionModes.activeState(session.id);
    const team = (state?.catalog.tools ?? [])
      .filter((tool) => tool.id.startsWith("team_task_"))
      .map((tool) => [tool.id, tool.group, tool.groupLabel]);
    // 协作工具（手工表）归 `subagent` 组：面板的分组与模型面同源。
    expect(team).toEqual([
      ["team_task_create", "subagent", "subagent"],
      ["team_task_get", "subagent", "subagent"],
      ["team_task_list", "subagent", "subagent"],
      ["team_task_update", "subagent", "subagent"],
    ]);
  });
});

describe("判据③：deny 对晚注册的工具生效", () => {
  test("成员资格变化之后 deny 的团队工具从可见集里消失，且不用重开会话", async () => {
    const { ctx, agent, enableTeam } = await mount();
    const session = await agent("deny-late");
    apply(ctx, session, "denyTeam");
    await ctx.systemPrompt.assemble(assembleContextFor(session));

    enableTeam();
    await step(ctx, session);

    // 协作工具归按需组 `subagent`（手工表）：describe 取签名才放行。
    expect(visibleNames(ctx, session)).not.toContain("team_task_get");
    expect(
      (await callTool(ctx, session, "describe_tool", "call-team", { group: "subagent" })).error,
    ).toBeUndefined();

    const names = visibleNames(ctx, session);
    expect(names).toContain("team_task_get");
    expect(names).not.toContain("team_task_create");
  });
});

describe("判据④：防雪崩 —— 连走 5 步，目录只增不减", () => {
  test("catalog 条数每一步都不减少（并集，不是替换）", async () => {
    const { ctx, agent, enableTeam } = await mount();
    const session = await agent("stable");
    apply(ctx, session, "nothing");
    await ctx.systemPrompt.assemble(assembleContextFor(session));
    enableTeam();

    const counts: number[] = [];
    for (let index = 0; index < 5; index += 1) {
      await step(ctx, session);
      counts.push((await catalogNames(ctx, session)).length);
    }

    // 第一次之后就该恒定：晚注册的名字只在第一次并入。
    const [first, ...rest] = counts;
    expect(rest.every((count) => count === first)).toBe(true);
    // 而且不是塌掉：目录里仍然有团队工具与 host 工具。
    const names = await catalogNames(ctx, session);
    expect(names).toContain("team_task_create");
    expect(names).toContain("ask_user_question");
  });
});

describe("判据⑤：deny 掉已存在的工具，它仍留在目录里", () => {
  test("面板要能把它勾回来：catalog 是「注册了什么」，不是「此刻可见什么」", async () => {
    const { ctx, agent } = await mount();
    const session = await agent("keep-listed");
    apply(ctx, session, "denyExisting");
    await ctx.systemPrompt.assemble(assembleContextFor(session));
    await step(ctx, session);

    expect(visibleNames(ctx, session)).not.toContain("ask_user_question");
    expect(await catalogNames(ctx, session)).toContain("ask_user_question");
  });
});

describe("判据⑥：并集不会把白名单模式变成全放行", () => {
  test("晚注册的团队工具在白名单模式下仍不可见", async () => {
    const { ctx, agent, enableTeam } = await mount();
    const session = await agent("narrow");
    apply(ctx, session, "narrow");
    await ctx.systemPrompt.assemble(assembleContextFor(session));

    enableTeam();
    await step(ctx, session);

    const names = visibleNames(ctx, session).filter((name) => name !== "describe_tool");
    expect(names).toEqual(["ask_user_question"]);
  });
});
describe("判据⑦：稳定之后工具面序列不抖（提示词不被无谓重注入）", () => {
  test("连续 5 个 pre-step：getAll(agent) 与 catalog 的序列逐项相同", async () => {
    // `tools:sdk` 那段系统提示词按 `getAll(scope)` 的**顺序**渲染（上游 `ToolsService` 构造里挂的回调），
    // 序列抖一次提示词就重注入一次。所以这里比的是**整份序列**（名字 + 顺序），不是条数。
    const { ctx, agent, enableTeam } = await mount();
    const session = await agent("stable-order");
    // 用一个**会重装收窄**的模式（deny 一件晚注册的团队工具）：稳定点就是在这次重装之后。
    apply(ctx, session, "denyTeam");
    await ctx.systemPrompt.assemble(assembleContextFor(session));
    enableTeam();
    // 稳定点：这一步把晚注册的名字并入，并按新的 known 重装 restrict。
    await step(ctx, session);

    const visible: string[][] = [];
    const catalogs: string[][] = [];
    for (let index = 0; index < 5; index += 1) {
      await step(ctx, session);
      visible.push(visibleNames(ctx, session));
      catalogs.push(await catalogNames(ctx, session));
    }

    for (const [index, names] of visible.entries()) {
      expect(names, "第 " + String(index + 1) + " 步的可见序列与稳定点相同").toEqual(visible[0]);
    }
    for (const [index, names] of catalogs.entries()) {
      expect(names, "第 " + String(index + 1) + " 步的目录序列与稳定点相同").toEqual(catalogs[0]);
    }
    // 稳定之后 deny 仍然生效、目录仍然留着它（面板能勾回来）。
    expect(visible[0]).not.toContain("team_task_create");
    expect(catalogs[0]).toContain("team_task_create");
  });
});
