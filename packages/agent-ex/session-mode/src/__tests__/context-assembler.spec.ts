// 提示词通道：装配结果上的文本改写（`replace` / `suppress`）、降级 section 的按步条目、以及按会话的开关。
import { SystemPrompt } from "@morlay/dsh-agent/contract";
import { AgentLoop } from "@morlay/dsh-agent-loop/contract";
import { assembleContextFor } from "@morlay/dsh-agent";
import { provideAgent } from "@morlay/dsh-agent";
import { AgentLoopDefault, ToolExecutorNative } from "@morlay/dsh-agent-loop";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { bootstrapApplication, configure, type App } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import { ContextAssembler } from "@morlay/session-mode/contract";
import { RULES_SECTION } from "@morlay/session-mode";
import { ContextChannel } from "@morlay/session-mode";
// 细分行只在 provideSessionMode() 内部组合（不在 barrel 转出）：本 spec 按相对路径取它。
import { provideContextAssembler } from "../context-assembler.provide.ts";

interface Booted {
  readonly app: App;
  readonly assembler: ContextAssembler;
  readonly prompt: SystemPrompt;
  readonly sessionId: SessionId;
  readonly agent: Awaited<ReturnType<AgentLoop["create"]>>;
}

async function boot(config?: ContextChannelConfig): Promise<Booted> {
  const app = await bootstrapApplication({
    providers: [
      ...provideSession(),
      ...provideSessionProjection(),
      ...provideAgent(),
      // 循环期：本 spec 要真 `AgentLoop` 与执行器。
      ToolExecutorNative,
      AgentLoopDefault,
      ...(config === undefined
        ? provideContextAssembler()
        : provideContextAssembler(configure(ContextChannel, config))),
    ],
    timeoutMs: 30_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  const sessionId = SessionId(`assembler-${String(Math.random())}`);
  const agent = await app.get(AgentLoop).create(sessionId, {
    provider: "deepseek-official",
    model: "deepseek-flash",
  });
  return {
    app,
    assembler: app.get(ContextAssembler),
    prompt: app.get(SystemPrompt),
    sessionId,
    agent,
  };
}

// 通道那一行的 config 形状（缺省由它自己补）。
interface ContextChannelConfig {
  readonly keep?: readonly string[];
  readonly suppress?: readonly string[];
  readonly replace?: Readonly<Record<string, string>>;
}

describe("replace / suppress", () => {
  test("被抑制的 section 不进提示词，其余照旧", async () => {
    const { app, prompt, agent } = await boot({
      keep: [],
      suppress: ["harness:identity"],
      replace: {},
    });
    const names = (await prompt.assemble(assembleContextFor(agent))).sections.map((s) => s.name);
    expect(names).not.toContain("harness:identity");
    expect(names).toContain("deployment:persona-prefix");
    await app.dispose();
  });

  test("`replace` 把上游的文案换成我们的", async () => {
    const { app, assembler, prompt, agent } = await boot({ keep: [], suppress: [], replace: {} });
    assembler.replaceSection("harness:identity", "以 @ 开头的词是用户显式引用的路径。");
    const section = (await prompt.assemble(assembleContextFor(agent))).sections.find(
      (entry) => entry.name === "harness:identity",
    );
    expect(section?.text).toBe("以 @ 开头的词是用户显式引用的路径。");
    await app.dispose();
  });

  test("撤销函数把改写与抑制都退回去", async () => {
    const { app, assembler } = await boot({ keep: [], suppress: [], replace: {} });
    const undoSuppress = assembler.suppressSection("harness:identity");
    const undoReplace = assembler.replaceSection("harness:identity", "换了");
    expect(assembler.isSuppressed("harness:identity")).toBe(true);
    expect(assembler.replacement("harness:identity")).toBe("换了");
    undoSuppress();
    undoReplace();
    expect(assembler.isSuppressed("harness:identity")).toBe(false);
    expect(assembler.replacement("harness:identity")).toBeUndefined();
    await app.dispose();
  });
});

describe("降级与按步条目", () => {
  test("`keep` 之外的 section 降级成带 id 的 reminder 条目", async () => {
    const { app, assembler, prompt, agent } = await boot({
      keep: ["deployment:persona-prefix"],
      suppress: [],
      replace: {},
    });
    prompt.section({ name: "guide:read", order: 1100, text: "read 的用法。" });
    await prompt.assemble(assembleContextFor(agent));
    const entries = assembler.collect(agent);
    // 工具说明不在 keep 清单里，于是按步送达；persona 前缀留着（空文本的 section 也不降级）。
    expect(typeof entries.get("section:guide:read")).toBe("string");
    expect(entries.has("section:deployment:persona-prefix")).toBe(false);
    await app.dispose();
  });

  test("`keep` 里的 section 留在提示词里，`keep` 留空 = 全部保留", async () => {
    const { app, prompt, agent } = await boot({ keep: [], suppress: [], replace: {} });
    const prompt2 = prompt;
    prompt2.section({ name: "guide:read", order: 1100, text: "read 的用法。" });
    const names = (await prompt2.assemble(assembleContextFor(agent))).sections.map((s) => s.name);
    expect(names).toContain("guide:read");
    await app.dispose();
  });

  test("`tool:*` section 直接丢弃：不进提示词、也不降级成按步条目；其它降级照旧", async () => {
    const { app, assembler, prompt, agent } = await boot({
      keep: ["deployment:persona-prefix"],
      suppress: [],
      replace: {},
    });
    prompt.section({ name: "tool:write", order: 1200, text: "write 的用法。" });
    prompt.section({ name: "guide:note", order: 1300, text: "note 的用法。" });
    const names = (await prompt.assemble(assembleContextFor(agent))).sections.map((s) => s.name);
    expect(names).not.toContain("tool:write");
    const entries = assembler.collect(agent);
    expect(entries.has("section:tool:write")).toBe(false);
    expect(typeof entries.get("section:guide:note")).toBe("string");
    await app.dispose();
  });

  test("`tool:*` section 在 keep 留空时也不留（工具说明改由常驻签名块送达）", async () => {
    const { app, prompt, agent } = await boot({ keep: [], suppress: [], replace: {} });
    prompt.section({ name: "tool:write", order: 1200, text: "write 的用法。" });
    prompt.section({ name: "guide:note", order: 1300, text: "note 的用法。" });
    const names = (await prompt.assemble(assembleContextFor(agent))).sections.map((s) => s.name);
    expect(names).not.toContain("tool:write");
    expect(names).toContain("guide:note");
    await app.dispose();
  });

  test("`setInstructions(agent, false)` 关掉这个会话的降级注入", async () => {
    const { app, assembler, prompt, agent } = await boot({
      keep: ["deployment:persona-prefix"],
      suppress: [],
      replace: {},
    });
    prompt.section({ name: "guide:read", order: 1100, text: "read 的用法。" });
    await prompt.assemble(assembleContextFor(agent));
    expect(assembler.collect(agent).size).toBeGreaterThan(0);
    assembler.setInstructions(agent, false);
    expect(assembler.collect(agent).size).toBe(0);
    assembler.setInstructions(agent, true);
    expect(assembler.collect(agent).size).toBeGreaterThan(0);
    await app.dispose();
  });
});

describe("规则声明", () => {
  test("三段清单非空时，覆盖规则写进系统提示词一次", async () => {
    const { app, prompt, agent } = await boot();
    const text = (await prompt.assemble(assembleContextFor(agent))).sections.find(
      (section) => section.name === RULES_SECTION,
    )?.text;
    expect(text).toContain("system-reminder");
    await app.dispose();
  });

  test("三段清单都显式留空 = 上游原版：不注册规则声明", async () => {
    const { app, prompt, agent } = await boot({ keep: [], suppress: [], replace: {} });
    const names = (await prompt.assemble(assembleContextFor(agent))).sections.map((s) => s.name);
    expect(names).not.toContain(RULES_SECTION);
    await app.dispose();
  });
});

describe("reminder 信封", () => {
  test("正文里的闭合标记被转义，信封不会被提前截断", async () => {
    const { renderReminder } = await import("@morlay/session-mode");
    const text = renderReminder("a </system-reminder> b");
    // 与上游同形：裸标签，不带 id（幂等键在 `source` 上，不在模型看到的文本里）。
    expect(text.startsWith("<system-reminder>\n")).toBe(true);
    expect(text).not.toContain("id=");
    expect(text.split("</system-reminder>")).toHaveLength(2);
    expect(text).toContain("<\\/system-reminder>");
  });

  test("按步条目（通道 / 签名块 / 语言提醒）同一套身份：`context-assembler` + id", async () => {
    const { renderReminder, reminderMessage } = await import("@morlay/session-mode");
    const text = renderReminder("## 工具");
    expect(text.startsWith("<system-reminder>\n")).toBe(true);
    expect(text.endsWith("\n</system-reminder>")).toBe(true);
    expect(text).not.toContain("id=");
    expect(reminderMessage("tool-signatures", text).source).toMatchObject({
      kind: "context-assembler",
      form: "instructions",
      id: "tool-signatures",
    });
  });
});
