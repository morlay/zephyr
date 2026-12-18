// 工具说明面：分组由上游 `guidance.section` 推导；常驻签名块一条幂等消息；按需组只列清单。
import { Tools } from "@morlay/dsh-agent/contract";
import type { Agent, UserMessage } from "@morlay/dsh-agent/contract";
import { assembleContextFor, defineTool } from "@morlay/dsh-agent";
import { ToolCallId } from "@morlay/dsh-agent/server";
import { SessionId } from "@morlay/dsh-session/contract";
import type { ModeConfig } from "@morlay/session-mode/contract";
import { createUserMessage } from "@deepseek-ai/dsh-llm";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import {
  describeTools,
  groupKeyOf,
  groupsOf,
  onDemandSectionsOf,
  type ToolGroupSource,
} from "@morlay/session-mode";
import type { PreStepDecision } from "../events.ts";
import { isRecord } from "../record.ts";
import type { TestContext } from "./support/context.ts";
import { dispatchPreStep } from "./support/pre-step.ts";
import { mountSessionModeApp } from "./support/mount-app.ts";
import { agentScopeOf } from "../agent-scope.ts";
import { installPtcSection } from "./support/fake-ptc-root.ts";

const TOOLS: readonly ToolGroupSource[] = [
  { name: "read", guidance: { section: "tool:read" } },
  { name: "bash" },
  { name: "subagent", guidance: { section: "tool:subagent" } },
  { name: "send_message", guidance: { section: "tool:subagent" } },
  { name: "mcp__agent-browser__open" },
  { name: "mcp__agent-browser__click" },
  { name: "mcp__other__load_tools", guidance: { section: "mcp:other:tools" } },
];

describe("分组推导：组 key 来自上游 guidance.section", () => {
  test("tool:<x> → <x>；mcp:<server>:tools → mcp:<server>；无 guidance 兜底工具名", () => {
    expect(groupKeyOf({ name: "read" })).toBe("read");
    expect(groupKeyOf({ name: "read", guidance: { section: "tool:read" } })).toBe("read");
    expect(groupKeyOf({ name: "subagent", guidance: { section: "tool:subagent" } })).toBe(
      "subagent",
    );
    expect(
      groupKeyOf({ name: "mcp__other__load_tools", guidance: { section: "mcp:other:tools" } }),
    ).toBe("mcp:other");
    // 没有 guidance 的 MCP 工具按名字归到它那个 server 的组。
    expect(groupKeyOf({ name: "mcp__agent-browser__open" })).toBe("mcp:agent-browser");
  });

  test("共享 section（>1 工具）与 MCP 组是按需组；落单工具并进 base 常驻组", () => {
    const groups = groupsOf(TOOLS);
    // 落单（无共享 section、无同前缀伙伴）：read 与 bash 都并进 `base` 常驻组。
    expect(groups.get("base")?.tools.map((tool) => tool.name)).toEqual(["read", "bash"]);
    expect(groups.get("base")?.demand).toBe("resident");
    expect(groups.get("subagent")?.demand).toBe("on-demand");
    expect(groups.get("subagent")?.tools.map((tool) => tool.name)).toEqual([
      "subagent",
      "send_message",
    ]);
    // 每个 MCP server 一组；只有一个工具也是按需（组 key 以 mcp: 开头）。
    expect(groups.get("mcp:agent-browser")?.demand).toBe("on-demand");
    expect(groups.get("mcp:other")?.demand).toBe("on-demand");
  });

  test("同前缀 ≥ 2 归成一组（前缀 = 去掉最后一段）；落单的并进 base 常驻组", () => {
    const groups = groupsOf([
      { name: "timeline_tree", guidance: { section: "tool:timeline_tree" } },
      { name: "timeline_tasks", guidance: { section: "tool:timeline_tasks" } },
      { name: "timeline_pull", guidance: { section: "tool:timeline_pull" } },
      { name: "user_terminal_list" },
      { name: "user_terminal_read" },
      { name: "terminal_open" },
      { name: "terminal_close" },
      { name: "read", guidance: { section: "tool:read" } },
      { name: "bash" },
    ]);
    expect(groups.get("timeline")?.tools.map((tool) => tool.name)).toEqual([
      "timeline_tree",
      "timeline_tasks",
      "timeline_pull",
    ]);
    expect(groups.get("timeline")?.demand).toBe("on-demand");
    // 前缀是去掉最后一段：`user_terminal_*` 与 `terminal_*` 各自成组（不是 `user`）。
    expect(groups.get("user_terminal")?.tools.map((tool) => tool.name)).toEqual([
      "user_terminal_list",
      "user_terminal_read",
    ]);
    expect(groups.get("user_terminal")?.demand).toBe("on-demand");
    expect(groups.get("terminal")?.tools.map((tool) => tool.name)).toEqual([
      "terminal_open",
      "terminal_close",
    ]);
    // 落单的（read、bash）并进 `base` 常驻组。
    expect(groups.get("base")?.tools.map((tool) => tool.name)).toEqual(["read", "bash"]);
    expect(groups.get("base")?.demand).toBe("resident");
  });

  test("手工表：协作工具归 subagent 组；MCP 资源工具跟随 mcp:* 归 mcp 组（都不进 base）", () => {
    const groups = groupsOf([
      { name: "subagent", guidance: { section: "tool:subagent" } },
      { name: "list_agents" },
      { name: "interrupt_agent" },
      { name: "send_message" },
      { name: "team_task_create" },
      { name: "job_list" },
      { name: "job_output" },
      { name: "job_kill" },
      { name: "list_mcp_resources" },
      { name: "read_mcp_resource" },
      { name: "read" },
    ]);
    expect(groups.get("subagent")?.tools.map((tool) => tool.name)).toEqual([
      "subagent",
      "list_agents",
      "interrupt_agent",
      "send_message",
      "team_task_create",
    ]);
    expect(groups.get("subagent")?.demand).toBe("on-demand");
    expect(groups.get("mcp")?.tools.map((tool) => tool.name)).toEqual([
      "list_mcp_resources",
      "read_mcp_resource",
    ]);
    expect(groups.get("mcp")?.demand).toBe("on-demand");
    // 手工表的 `job_*` 也进 `base`（不单独成 `job` 组），与落单的 `read` 一起。
    expect(groups.get("base")?.tools.map((tool) => tool.name)).toEqual([
      "job_list",
      "job_output",
      "job_kill",
      "read",
    ]);
    expect(groups.get("job")).toBeUndefined();
  });

  test("组的顺序：普通组 A-Z（base 在最前），MCP 组永远在最后", () => {
    const groups = groupsOf([
      { name: "timeline_tree" },
      { name: "timeline_tasks" },
      { name: "terminal_open" },
      { name: "terminal_close" },
      { name: "read" },
      { name: "subagent", guidance: { section: "tool:subagent" } },
      { name: "list_agents" },
      { name: "mcp__b__x" },
      { name: "mcp__a__y" },
      { name: "read_mcp_resource" },
    ]);
    expect([...groups.keys()]).toEqual([
      "base",
      "subagent",
      "terminal",
      "timeline",
      "mcp",
      "mcp:a",
      "mcp:b",
    ]);
  });

  test("按需组的 section 名不进 system（PTC 下随 describe 返回）", () => {
    const sections = onDemandSectionsOf(TOOLS);
    expect([...sections].toSorted()).toEqual([
      "mcp:other:tools",
      "tool:mcp__agent-browser__click",
      "tool:mcp__agent-browser__open",
      "tool:subagent",
    ]);
  });
});

describe("按需组清单（describe_tool() 与签名块同源）", () => {
  test("一行一组：组名 + 组内首条工具 description 首行（不再逐行重复按需提示）", () => {
    const text = describeTools([
      { name: "read", description: "读文件。", guidance: { section: "tool:read" } },
      {
        name: "send_message",
        description: "发消息。\n第二条",
        guidance: { section: "tool:subagent" },
      },
      {
        name: "delegate",
        description: "启动子代理。\n更多",
        guidance: { section: "tool:subagent" },
      },
    ]);
    expect(text.split("\n")).toEqual(["- `subagent` — 启动子代理。"]);
    expect(text).not.toContain("按需：先 describe_tool");
  });

  test("MCP 组聚合成一行 `mcp:*`（不逐个 server 列）", () => {
    const text = describeTools([
      { name: "mcp__a__open", description: "A open" },
      { name: "mcp__b__close", description: "B close" },
      { name: "send_message", description: "发消息", guidance: { section: "tool:subagent" } },
      { name: "delegate", description: "子代理", guidance: { section: "tool:subagent" } },
    ]);
    expect(text.split("\n")).toEqual([
      "- `subagent` — 子代理",
      "- `mcp:*` — MCP 资源（每个 server 一组）",
    ]);
  });

  test("MCP 资源工具的 mcp 组也并进 `mcp:*` 一行", () => {
    const text = describeTools([
      { name: "read_mcp_resource", description: "读资源" },
      { name: "list_mcp_resources", description: "列资源" },
    ]);
    expect(text.split("\n")).toEqual(["- `mcp:*` — MCP 资源（每个 server 一组）"]);
  });

  test("前缀组在清单里也是一行（组名 + 组内首条 tool description 首行）", () => {
    const text = describeTools([
      { name: "timeline_tree", description: "任务树。\n更多" },
      { name: "timeline_tasks", description: "更新任务。" },
    ]);
    // 组内首条按工具名排序（`timeline_tasks` < `timeline_tree`）。
    expect(text.split("\n")).toEqual(["- `timeline` — 更新任务。"]);
  });

  test("没有按需组时清单是空串", () => {
    expect(
      describeTools([
        { name: "read", description: "读文件。", guidance: { section: "tool:read" } },
      ]),
    ).toBe("");
  });
});

function toolOf(name: string, description: string, section?: string) {
  return defineTool({
    name,
    description,
    ...(section === undefined
      ? {}
      : {
          guidance: {
            section,
            order:
              section === "tool:subagent" ? ("TOOL_SUBAGENT" as const) : ("TOOL_READ" as const),
            text: `${name} 的上游说明。`,
          },
        }),
    parameters: {},
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: value }],
    },
    execute: async () => "ok",
  });
}

function prompt(text: string): UserMessage {
  return createUserMessage({ content: [{ type: "text", text }], source: { kind: "user" } });
}

describe("常驻签名块：常驻组 TS 签名 + 按需组清单，文本不变不重发", () => {
  test("首步注入一条；相同文本不重发；常驻工具集变了才重发", async () => {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      modes: { default: "coding", modes: { coding: modeOf("编码模式") } },
    });
    onTestFinished(() => app.dispose());
    const tools = app.get(Tools);
    tools.register(toolOf("read", "Read text files.\nNEVER use cat.", "tool:read"));
    tools.register(toolOf("bash", "Run shell commands."));
    tools.register(toolOf("send_message", "Send a message.", "tool:subagent"));
    tools.register(toolOf("delegate", "Start a subagent.", "tool:subagent"));
    const { agent } = await ctx.agents.create({ sessionId: SessionId("tool-surfaces") });
    installPtcSection(agentScopeOf(agent));
    // 一步装配：收口按 `tools:ptc-only` 判出 PTC（PTC 规则才生效）。
    await ctx.systemPrompt.assemble(assembleContextFor(agent));

    const runStep = async (input: UserMessage[]): Promise<UserMessage[]> => {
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
    };

    const first = await runStep([prompt("任务")]);
    expect(first).toHaveLength(2);
    const signature = first[1]!;
    expect(signature.source).toMatchObject({
      kind: "context-assembler",
      form: "instructions",
      id: "tool-signatures",
    });

    const text = first[1]!.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
    expect(text).toMatch(/^<system-reminder>\n/);
    expect(text).toContain("interface ToolsSdk {");
    // `describe_tool` 的声明只在 system 骨架里，签名块不重复。
    expect(text).not.toMatch(/describe_tool\(args:/);
    // 常驻组：上游 description 的首行当 doc，签名直接可见。
    expect(text).toContain("/** Read text files. */");
    expect(text).not.toContain("NEVER use cat.");
    expect(text).toContain("read(args:");
    expect(text).toContain("bash(args:");
    // 常驻工具的说明：有 guidance 的一个工具一条（上游原文）；没有 guidance 的不列。
    expect(text).toContain("常驻工具的说明：");
    expect(text).toContain("- `read`：read 的上游说明。");
    expect(text).not.toContain("- `bash`：");
    // 按需组：只有一行清单，签名不在签名块里。
    expect(text).not.toContain("send_message(args:");
    expect(text).not.toContain("delegate(args:");
    expect(text).toContain("按需组：");
    expect(text).toContain("- `subagent` — Start a subagent.");
    expect(text).not.toContain("按需：先 describe_tool");

    // 落库之后同文本不再重发。
    agent.session.append("user/message", signature, { surfaceOp: "append" });
    const second = await runStep([prompt("继续")]);
    expect(second).toHaveLength(1);

    // 常驻工具集变了（新注册一件常驻工具）：下一步重发一条新的。
    tools.register(toolOf("write", "Create or replace a file.", "tool:write"));
    const third = await runStep([prompt("再继续")]);
    expect(third).toHaveLength(2);
    const changed = third[1]!.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
    expect(changed).toContain("/** Create or replace a file. */");
    expect(changed).toContain("write(args:");
    expect(changed).toContain("- `write`：write 的上游说明。");
  });
});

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

async function preStepOf(
  ctx: TestContext,
  agent: Agent,
  input: UserMessage[],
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

function textOf(message: UserMessage): string {
  return message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
}

// 本步注入的常驻签名块正文（按幂等键 `tool-signatures` 找那条消息）。
function signatureTextOf(messages: readonly UserMessage[]): string {
  const signature = messages.find((message) => {
    const source: unknown = message.source;
    return (
      isRecord(source) &&
      source["kind"] === "context-assembler" &&
      source["id"] === "tool-signatures"
    );
  });
  if (signature === undefined) throw new Error("本步没有注入常驻签名块");
  return textOf(signature);
}

describe("签名块与 describe 的输入：可见集与 agent scope 工具", () => {
  test("非 PTC：签名块不注入（没有 ToolsSdk）", async () => {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      modes: false,
    });
    onTestFinished(() => app.dispose());
    app.get(Tools).register(toolOf("read", "Read text files.", "tool:read"));
    const { agent } = await ctx.agents.create({ sessionId: SessionId("surfaces-non-ptc") });
    // 一步装配：没有 `tools:ptc-only` → 判非 PTC。
    await ctx.systemPrompt.assemble(assembleContextFor(agent));

    const messages = await preStepOf(ctx, agent, [prompt("任务")]);
    expect(messages).toHaveLength(1);
    expect(JSON.stringify(messages.map((message) => message.source))).not.toContain(
      "tool-signatures",
    );
  });

  test("模式 denyTools 挡掉的常驻工具不进签名块（可见集经 restrict）", async () => {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      modes: {
        default: "coding",
        modes: { coding: modeOf("编码模式", { denyTools: ["bash"] }) },
      },
    });
    onTestFinished(() => app.dispose());
    const tools = app.get(Tools);
    tools.register(toolOf("read", "Read text files.", "tool:read"));
    tools.register(toolOf("bash", "Run shell commands."));
    const { agent } = await ctx.agents.create({ sessionId: SessionId("surfaces-deny") });
    installPtcSection(agentScopeOf(agent));
    ctx.sessionModes.applyTo(agent, "coding", { record: false });
    // 一步装配让 restrict 落到注册表视图上。
    await ctx.systemPrompt.assemble(assembleContextFor(agent));

    const text = signatureTextOf(await preStepOf(ctx, agent, [prompt("任务")]));
    expect(text).toContain("/** Read text files. */");
    expect(text).toContain("read(args:");
    expect(text).not.toContain("/** Run shell commands. */");
    expect(text).not.toContain("bash(args:");
  });

  test("agent scope 注册的 MCP 工具放行后不进常驻签名块，清单按 MCP 合并成一行 `mcp:*`", async () => {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      modes: { default: "coding", modes: { coding: modeOf("编码模式") } },
    });
    onTestFinished(() => app.dispose());
    app.get(Tools).register(toolOf("read", "Read text files.", "tool:read"));
    const { agent } = await ctx.agents.create({ sessionId: SessionId("surfaces-mcp-scope") });
    installPtcSection(agentScopeOf(agent));
    // MCP 加载的工具注册在 agent scope（不是全局层）：unscoped 的 `getAll()` 看不到它。
    agent.ctx.tools.register(toolOf("mcp__srv__t", "MCP srv tool."));
    ctx.sessionModes.applyTo(agent, "coding", { record: false });
    await ctx.systemPrompt.assemble(assembleContextFor(agent));

    // `describe_tool({ group })` 放行这个按需组（同时把它的签名与上游原文返回）。
    const described = await ctx.tools.execute({
      calls: [
        {
          type: "tool-call",
          id: ToolCallId("describe-mcp"),
          name: "describe_tool",
          arguments: JSON.stringify({ group: "mcp:srv" }),
        },
      ],
      agent,
      signal: new AbortController().signal,
    });
    expect(JSON.stringify(described.results[0]?.result ?? {})).toContain("mcp__srv__t");

    const text = signatureTextOf(await preStepOf(ctx, agent, [prompt("任务")]));
    expect(text).not.toContain("mcp__srv__t(args:");
    expect(text).not.toContain("/** MCP srv tool. */");
    expect(text).toContain("- `mcp:*` — MCP 资源（每个 server 一组）");
    expect(text).not.toContain("mcp:srv`");

    // `describe_tool()` 无参的清单同样按 MCP 合并成一行。
    const listed = await ctx.tools.execute({
      calls: [
        {
          type: "tool-call",
          id: ToolCallId("describe-list"),
          name: "describe_tool",
          arguments: "{}",
        },
      ],
      agent,
      signal: new AbortController().signal,
    });
    expect(JSON.stringify(listed.results[0]?.result ?? {})).toContain("mcp:*");
  });
});
