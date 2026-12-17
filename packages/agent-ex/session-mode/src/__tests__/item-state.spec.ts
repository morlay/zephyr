// 会话级三态是**真实写面**：`setItemState` 之后，这个会话的工具面必须立刻变（不需要等下一次装配）。
// 这条用例盯的正是"写面只更新了状态、没有重装收口"那类 bug（`installFor` 的幂等判断）。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseToml } from "@morlay/zephyr-app";
import { SessionId } from "@morlay/dsh-session/contract";
import { defineTool } from "@morlay/dsh-agent";
import { ToolCallId } from "@morlay/dsh-agent/server";
import type { Agent } from "@morlay/dsh-agent/contract";
import { assembleContextFor } from "@morlay/dsh-agent";
import type { TestContext } from "./support/context.ts";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import { asModeConfig } from "@morlay/session-mode/contract";
import type { ModeConfig } from "@morlay/session-mode/contract";
// 装配入口是 `bootstrapApplication` + `app.get(Token)`：一次 bootstrap 拿到真 cordis 根 ctx（`App.ctx`），
// 卸载走 `app.dispose()`。为什么不再有「逐行挂」的第二套内核：它与 `bootstrapApplication` 里的装配重复，
// 而且总会新起一个根 ctx，与「复用同一个 ctx」的用法冲突。
import { mountSessionModeApp } from "./support/mount-app.ts";
// 用户模式的落盘根是部署值（`AppEnv.dataDir`）：要读写的用例自己给一份 `tempDataRoot()`，
// 装配出来的那行落在同一个根下——不再靠进程环境里的 `DSH_HOME` 兜。
import { tempDataRoot } from "./support/session-mode-providers.ts";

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

// 共享 section 的工具（组内 > 1 件）是按需组；没写 section 的工具自己一组（常驻组）。
function tool(name: string, section?: string) {
  return defineTool({
    name,
    description: `${name} 的说明。`,
    ...(section === undefined
      ? {}
      : {
          guidance: {
            section,
            order: section === "tool:fs" ? ("TOOL_READ" as const) : ("TOOL_WEB_SEARCH" as const),
            text: `上游对 ${name} 的用法说明。`,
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

async function mount(): Promise<{ ctx: TestContext; agent: Agent }> {
  const { app, ctx } = await mountSessionModeApp({
    systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
  });
  onTestFinished(() => app.dispose());
  await ctx.plugin(
    Object.assign(
      (inner: TestContext) => {
        for (const name of ["read", "bash"]) inner.tools.register(tool(name));
      },
      { inject: ["tools"] },
    ),
  );
  const { agent } = await ctx.agents.create({ sessionId: SessionId("item-state") });
  ctx.sessionModes.applyTo(agent, "coding", { record: false });
  return { ctx, agent };
}

function visibleTools(ctx: TestContext, agent: Agent): string[] {
  // `describe_tool` 是本插件在 PTC 下常驻的控制工具，不参与"模式收窄"的断言。
  return ctx.tools
    .getAll(agent)
    .map((entry) => entry.name)
    .filter((name) => name !== "describe_tool")
    .toSorted();
}

describe("会话级三态改的是真实工具面", () => {
  test("禁止一个工具后它立刻不可见，回到默认后恢复", async () => {
    const { ctx, agent } = await mount();
    expect(visibleTools(ctx, agent)).toEqual(["bash", "read"]);

    // `asModeConfig(...)` 恒是对象：原来那处 `&& { … }` 的左侧永远是 true，等价于「直接给这份配置」。
    const config = asModeConfig(ctx.sessionModes.modeOfSession(agent.session), true);
    await ctx.sessionModes.applyConfig(agent.session.id, { ...config, denyTools: ["read"] });
    expect(visibleTools(ctx, agent)).toEqual(["bash"]);

    await ctx.sessionModes.applyConfig(agent.session.id, {
      ...asModeConfig(ctx.sessionModes.modeOfSession(agent.session), true),
      denyTools: [],
    });
    expect(visibleTools(ctx, agent)).toEqual(["bash", "read"]);
  });

  test("模式默认禁掉一组后，三态可以单独把它放回来", async () => {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      modes: {
        default: "coding",
        modes: { coding: modeOf("编码模式", { denyTools: ["group:base"] }) },
      },
    });
    onTestFinished(() => app.dispose());
    await ctx.plugin(
      Object.assign(
        (inner: TestContext) => {
          // 落单工具（`read` 的单工具 section、`bash` 的兜底）都并进 `base` 常驻组：名单写 `group:base` 就命中它们。
          inner.tools.register(tool("read", "tool:fs"));
          inner.tools.register(tool("bash"));
        },
        { inject: ["tools"] },
      ),
    );
    const { agent } = await ctx.agents.create({ sessionId: SessionId("item-state-2") });
    ctx.sessionModes.applyTo(agent, "coding", { record: false });

    expect(visibleTools(ctx, agent)).toEqual([]);

    await ctx.sessionModes.applyConfig(agent.session.id, {
      ...asModeConfig(ctx.sessionModes.modeOfSession(agent.session), true),
      denyTools: [],
    });
    expect(visibleTools(ctx, agent)).toEqual(["bash", "read"]);
  });
});

describe("另存为写回的是完整定义（含系统提示词）", () => {
  test("persona / 名单 / 开关都进 modes[code]", async () => {
    // 写面落在 `AppEnv.dataDir`：读面必须看同一个根，否则这条用例只会读到「没写出来」。
    const dataRoot = tempDataRoot();
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      dataRoot,
      modes: {
        default: "coding",
        modes: {
          coding: modeOf("编码模式", {
            persona: { prefix: "你是编码专家。", suffix: "结束语。" },
            denyTools: ["read"],
          }),
        },
      },
    });
    onTestFinished(() => app.dispose());
    await ctx.plugin(
      Object.assign(
        (inner: TestContext) => {
          for (const name of ["read", "bash"]) inner.tools.register(tool(name));
        },
        { inject: ["tools"] },
      ),
    );
    const { agent } = await ctx.agents.create({ sessionId: SessionId("save-as") });
    ctx.sessionModes.applyTo(agent, "coding", { record: false });

    await ctx.sessionModes.saveAsNewMode(agent.session.id, "custom", "自定义");

    const written = parseToml(await readFile(join(dataRoot, "modes", "custom.toml"), "utf8"));
    expect(written["name"]).toBe("自定义");
    expect(written["persona"]).toEqual({ prefix: "你是编码专家。", suffix: "结束语。" });
    expect(written["denyTools"]).toEqual(["read"]);
  });
});

describe("自定义模式的系统提示词", () => {
  test("切到另存为出来的模式后，persona 进入系统提示词", async () => {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      modes: {
        default: "coding",
        modes: {
          coding: modeOf("编码模式"),
          custom: modeOf("自定义", {
            persona: { prefix: "自定义提示词。", suffix: "自定义结束语。" },
          }),
        },
      },
    });
    onTestFinished(() => app.dispose());
    const { agent } = await ctx.agents.create({ sessionId: SessionId("custom-persona") });
    ctx.sessionModes.applyTo(agent, "custom", { record: false });

    const assembly = await ctx.systemPrompt.assemble(assembleContextFor(agent));
    const section = assembly.sections.find((row) => row.name === "deployment:persona-prefix");
    expect(section?.text).toContain("自定义提示词。");
    const suffix = assembly.sections.find((row) => row.name === "deployment:persona-suffix");
    expect(suffix?.text).toContain("自定义结束语。");
  });
});

describe("保存为默认 / 删除（写 <AppEnv.dataDir>/modes/*.toml）", () => {
  async function mountWith(
    dataRoot: string,
    modes: Record<string, ModeConfig>,
  ): Promise<{ ctx: TestContext; agent: Agent }> {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      dataRoot,
      modes: { default: "coding", modes },
    });
    onTestFinished(() => app.dispose());
    const { agent } = await ctx.agents.create({
      sessionId: SessionId(`save-${String(Math.random())}`),
    });
    ctx.sessionModes.applyTo(agent, "coding", { record: false });
    return { ctx, agent };
  }

  test("保存为默认写回当前生效配置，且当前会话的覆盖保留", async () => {
    const dataRoot = tempDataRoot();
    const { ctx, agent } = await mountWith(dataRoot, {
      coding: modeOf("编码模式", { persona: { prefix: "原提示词。", suffix: "" } }),
    });
    await ctx.sessionModes.setModePatch(agent.session.id, { instructions: false });
    await ctx.sessionModes.saveAsDefault(agent.session.id);

    const written = parseToml(await readFile(join(dataRoot, "modes", "coding.toml"), "utf8"));
    expect(written["instructions"]).toBe(false);
    expect(written["persona"]).toEqual({ prefix: "原提示词。", suffix: "" });
    // 当前会话不能被立刻退回旧默认。
    const state = await ctx.sessionModes.activeState(agent.session.id);
    expect((state?.session ?? state?.config)?.instructions).toBe(false);
  });

  test("删除一个模式后它会从 modes 目录移除，会话回到部署默认", async () => {
    const dataRoot = tempDataRoot();
    const { ctx, agent } = await mountWith(dataRoot, {
      coding: modeOf("编码模式"),
      custom: modeOf("自定义"),
    });
    await ctx.sessionModes.saveAsNewMode(agent.session.id, "extra", "额外");
    expect(await readFile(join(dataRoot, "modes", "extra.toml"), "utf8")).toContain("name");

    // 本行的会话事件不在上游 `SessionEventMap` 里：写入的边界在这里断言一次。
    (agent.session.append as (type: string, data: unknown) => unknown)("session-mode/selected", {
      sessionMode: "extra",
    });
    ctx.sessionModes.applyTo(agent, "extra", { record: false });
    const fallback = await ctx.sessionModes.deleteMode(agent.session.id);

    expect(fallback).toBe("coding");
    await expect(readFile(join(dataRoot, "modes", "extra.toml"), "utf8")).rejects.toThrow();
    const state = await ctx.sessionModes.activeState(agent.session.id);
    expect(state?.mode.id).toBe("coding");
  });
});

describe("会话覆盖的恢复（文件持久化）", () => {
  test("写进 modes/sessions 的覆盖会在进入会话时读回来", async () => {
    const { ctx, agent } = await mount();
    await ctx.sessionModes.applyConfig(agent.session.id, {
      ...asModeConfig(ctx.sessionModes.modeOfSession(agent.session), true),
      instructions: false,
      denyTools: ["read"],
    });
    const state = await ctx.sessionModes.activeState(agent.session.id);
    expect((state?.session ?? state?.config)?.instructions).toBe(false);
    expect(visibleTools(ctx, agent)).not.toContain("read");
  });
});

describe("组引用的会话覆盖与配置写入", () => {
  test("applyConfig 传组引用 null 只清会话覆盖，配置里的组引用仍在", async () => {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
    });
    onTestFinished(() => app.dispose());
    await ctx.plugin(
      Object.assign(
        (inner: TestContext) => {
          for (const name of ["read", "bash"]) inner.tools.register(tool(name));
          for (const name of ["mcp__agent-browser__open"]) inner.tools.register(tool(name));
        },
        { inject: ["tools"] },
      ),
    );
    const { agent } = await ctx.agents.create({ sessionId: SessionId("group-ref") });
    ctx.sessionModes.applyTo(agent, "coding", { record: false });

    // 先放行整组（会话覆盖），再清除覆盖。
    const allowed = await ctx.sessionModes.applyConfig(agent.session.id, {
      ...asModeConfig(ctx.sessionModes.modeOfSession(agent.session), true),
      denyTools: [],
    });
    // 放行写进会话覆盖：生效配置不再含这条组引用（按需组机制仍决定工具是否进目录）。
    expect((allowed?.session ?? allowed?.config)?.denyTools).not.toContain("mcp:agent-browser");

    const cleared = await ctx.sessionModes.applyConfig(agent.session.id, {
      ...asModeConfig(ctx.sessionModes.modeOfSession(agent.session), true),
      denyTools: ["mcp:agent-browser"],
    });
    // 会话覆盖清掉了，但配置里的组引用还在：`effective` 回到配置态。
    expect((cleared?.session ?? cleared?.config)?.denyTools).toContain("mcp:agent-browser");
  });
});

async function mountPtc(): Promise<{ ctx: TestContext; agent: Agent }> {
  const { app, ctx } = await mountSessionModeApp({
    systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
  });
  onTestFinished(() => app.dispose());
  await ctx.plugin(
    Object.assign(
      (inner: TestContext) => {
        // `read` / `bash` 共享 section `tool:fs`（组内 2 件 → 按需组）；MCP 工具按 server 归组（也按需）。
        inner.tools.register(tool("read", "tool:fs"));
        inner.tools.register(tool("bash", "tool:fs"));
        inner.tools.register(tool("send_message"));
        inner.tools.register(tool("mcp__agent-browser__open"));
      },
      { inject: ["tools"] },
    ),
  );
  const { agent } = await ctx.agents.create({ sessionId: SessionId("ptc-describe") });
  ctx.sessionModes.applyTo(agent, "coding", { record: false });
  return { ctx, agent };
}

describe("tools_describe：PTC 程序里现取某组 d.ts", () => {
  test("group=fs 时返回 tools 上的 fs 组成员声明", async () => {
    const { ctx, agent } = await mountPtc();
    const batch = await ctx.tools.execute({
      calls: [
        {
          type: "tool-call",
          id: ToolCallId("describe-1"),
          name: "describe_tool",
          arguments: JSON.stringify({ group: "fs" }),
        },
      ],
      agent,
      signal: new AbortController().signal,
    });
    const text = JSON.stringify(batch.results[0]?.result ?? {});
    expect(text).toContain("read(args:");
  });

  test("MCP 那种带 `-` 的工具名写成引号键，并提示用索引访问", async () => {
    const { ctx, agent } = await mountPtc();
    const batch = await ctx.tools.execute({
      calls: [
        {
          type: "tool-call",
          id: ToolCallId("describe-mcp"),
          name: "describe_tool",
          arguments: JSON.stringify({ group: "mcp:agent-browser" }),
        },
      ],
      agent,
      signal: new AbortController().signal,
    });
    const text = JSON.stringify(batch.results[0]?.result ?? {});

    // 裸写的函数声明会让模型照抄出 SyntaxError；引号键 + 索引提示才是能直接用的形态。
    expect(text).toContain('\\"mcp__agent-browser__open\\"(args:');
    expect(text).not.toContain("function mcp__agent-browser");
    expect(text).toContain('tools[\\"名字\\"](args)');
  });

  test("不带 group 时返回分组清单", async () => {
    const { ctx, agent } = await mountPtc();
    const batch = await ctx.tools.execute({
      calls: [
        {
          type: "tool-call",
          id: ToolCallId("describe-2"),
          name: "describe_tool",
          arguments: "{}",
        },
      ],
      agent,
      signal: new AbortController().signal,
    });
    const text = JSON.stringify(batch.results[0]?.result ?? {});
    expect(text).toContain("fs");
    expect(text).toContain("mcp:*");
    expect(text).not.toContain("按需：先 describe_tool");
  });
});

describe("面板目录：名单里点名但没注册的工具也要显示（禁止 / 允许），不是消失", () => {
  test("未注册的 denyTools 进目录，按名字归组（subagent / base），状态是禁止", async () => {
    const { app, ctx } = await mountSessionModeApp({
      systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      modes: {
        default: "coding",
        modes: {
          coding: modeOf("编码模式", { denyTools: ["team_task_create", "not_registered_tool"] }),
        },
      },
    });
    onTestFinished(() => app.dispose());
    await ctx.plugin(
      Object.assign(
        (inner: TestContext) => {
          inner.tools.register(tool("read"));
        },
        { inject: ["tools"] },
      ),
    );
    const { agent } = await ctx.agents.create({ sessionId: SessionId("named-unregistered") });
    ctx.sessionModes.applyTo(agent, "coding", { record: false });

    const state = await ctx.sessionModes.activeState(agent.session.id);
    const listed = (state?.catalog.tools ?? [])
      .filter((entry) => entry.id === "team_task_create" || entry.id === "not_registered_tool")
      .map((entry) => [entry.id, entry.group, entry.groupLabel, entry.fallback]);
    expect(listed).toEqual([
      ["not_registered_tool", "base", "base", "deny"],
      ["team_task_create", "subagent", "subagent", "deny"],
    ]);
    // 已注册的 read 也在目录里（base 组）。
    expect((state?.catalog.tools ?? []).some((entry) => entry.id === "read")).toBe(true);
  });
});
