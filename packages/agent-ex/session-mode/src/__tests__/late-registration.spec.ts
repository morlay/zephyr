// 注册项**晚于 `apply`** 出现时，目录与 deny 都必须跟上（团队工具就是这么来的）。
//
// 症状：会话模式面板里看不到 `team_task_create` 那一套，而且手写 deny 也关不掉。
// 根因：`SessionScopeDefault.apply()` 在 `AgentCreated` 时把注册项快照了两次（`catalogs` 与 `face.known`），
// 而团队工具是**按成员资格动态注册**的（`teams.setEnabled(agent, true)` 之后才出现），晚于 `apply`。
// 修法（用户已拍板）：目录读时现算；`known` 在每回合的 `agent/pre-step` 上比对，变了就重装收窄。
//
// 这里用**真 cordis 装配 + 真注册表**模拟那条路径：`apply` 之后才调 `ctx.tools.register(...)`。
// 为什么不用 `agentScopeOf(agent).tools.register`：那种注册项连 `tools.restrict` 都收不了（它只认全局名），
// 与真机上「团队工具能被 deny」不符——拿它当替身会把这个 bug 测成假绿。
import type { Agent } from "@morlay/dsh-agent/contract";
import { assembleContextFor, defineTool } from "@morlay/dsh-agent";
import { SessionId } from "@morlay/dsh-session/contract";
import { Injectable } from "@morlay/zephyr";
import { ContextAssembler, type AssemblerEntries } from "../contract/context-assembler.contract.ts";
import type { ModeConfig } from "@morlay/session-mode/contract";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import type { PreStepDecision } from "../events.ts";
import type { TestContext } from "./support/context.ts";
import { mountSessionModeApp } from "./support/mount-app.ts";
import { dispatchPreStep } from "./support/pre-step.ts";

// 团队那一套工具名（顺序与上游注册一致）：它们的共同点是「成员资格变化之后才出现」。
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
  // 不设收窄：目录与 deny 的判据都在这个模式下看。
  nothing: modeOf("无名单模式"),
  // 黑名单点名一件团队工具：它必须真的关掉。
  denyTeam: modeOf("排除团队任务模式", { denyTools: ["team_task_create"] }),
  // 白名单模式：`known` 现算之后不能变成「全放行」。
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

  // host 平面先装一件白名单内的工具（白名单模式的「留」就靠它）。
  await ctx.plugin(
    Object.assign(
      (inner: TestContext) => {
        inner.tools.register(fixtureTool("ask_user_question"));
      },
      { inject: ["tools"] },
    ),
  );

  const agent = async (id: string): Promise<Agent> =>
    (
      await ctx.agents.create({
        sessionId: SessionId(`session-mode-late-${id}-${String(Math.random())}`),
      })
    ).agent;

  // 「成员资格变化」= 这一套工具**在 `apply` 之后才出现**（上游团队工具行就是在这个时机把它们装上去的）。
  // 这里用工具的公开注册口（`Tools.register`）复现那个时机；注册表本身是真的，没有替身。
  const enableTeam = (): void => {
    for (const name of TEAM_TOOLS) ctx.tools.register(fixtureTool(name));
  };

  return { ctx, agent, enableTeam };
}

function apply(ctx: TestContext, agent: Agent, modeId: string): void {
  ctx.sessionModes.applyTo(agent, modeId, { record: false });
}

// 走一步真的 pre-step：这是「注册项变了就重装收窄」的检查点。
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

// 这个 agent 的注册项（收窄之后）：读口是上游打过补丁的 `ctx.tools.registrations`（根 `getAll()` 在 PTC 下只有一条）。
function registeredNames(ctx: TestContext, agent: Agent): string[] {
  return ctx.tools.registrations.getAll(agent).map((tool) => tool.name);
}

describe("注册项晚于 apply 出现", () => {
  test("目录读时现算：团队工具出现在模式面板的 catalog 里", async () => {
    const { ctx, agent, enableTeam } = await mount();
    const session = await agent("catalog");
    apply(ctx, session, "nothing");
    // 先走一次装配（`apply` 那一刻的快照就是在这之后被读到的）。
    await ctx.systemPrompt.assemble(assembleContextFor(session));

    enableTeam();

    const state = await ctx.sessionModes.activeState(session.session.id);
    const names = (state?.catalog.tools ?? []).map((tool) => tool.id);
    expect(names).toContain("team_task_create");
    expect(names).toContain("send_message");
    expect(names).toContain("list_agents");
  });
});

describe("deny 对晚注册的工具生效", () => {
  test("成员资格变化之后 deny 的团队工具真的关掉，且不用重开会话", async () => {
    const { ctx, agent, enableTeam } = await mount();
    const session = await agent("deny");
    apply(ctx, session, "denyTeam");
    await ctx.systemPrompt.assemble(assembleContextFor(session));

    enableTeam();
    await step(ctx, session);

    expect(registeredNames(ctx, session)).toContain("team_task_get");
    expect(registeredNames(ctx, session)).not.toContain("team_task_create");
  });
});

describe("白名单模式不因现算而全放行", () => {
  test("晚注册的团队工具仍被白名单挡在外面", async () => {
    const { ctx, agent, enableTeam } = await mount();
    const session = await agent("narrow");
    apply(ctx, session, "narrow");
    await ctx.systemPrompt.assemble(assembleContextFor(session));

    enableTeam();
    await step(ctx, session);

    const names = registeredNames(ctx, session).filter((name) => name !== "describe_tool");
    expect(names).toEqual(["ask_user_question"]);
  });
});