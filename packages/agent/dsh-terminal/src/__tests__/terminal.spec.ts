// `provideTerminal()` 这三行的装配判据：**三条行都装得起来、注册表与工具真注册上了、卸载干净**。
//
// 为什么这个包要自带用例（而不是只靠装配层的整装用例）：`terminals` 是上游自己发布的服务名，
// 面板行与工具行按名字注入它；名字对不上时的现象是装配期/运行期点名，与「整份清单装得起来」无关。
// 一棵最小树就能把这条路径钉在离故障最近的地方。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { bootstrapApplication, type App, type ProviderList } from "@morlay/zephyr";
import { AppEnv } from "@morlay/zephyr-app";
import { createTestingAppEnv } from "@morlay/zephyr-app/testing";
import { provideAgent } from "@morlay/dsh-agent";
import { ToolRegistrations, WorkingDirectory } from "@morlay/dsh-agent/contract";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { provideSessionPersistence } from "@morlay/dsh-session-persistence";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";
import { TerminalEndpoint } from "@morlay/dsh-shell/endpoint";
import { Terminals } from "@morlay/dsh-terminal/contract";
import { provideTerminal } from "../index.ts";

/** 上游 `@deepseek-ai/dsh-tool-terminal` 注册的六个模型面工具。 */
const PTY_TOOLS = [
  "terminal_open",
  "terminal_send",
  "terminal_read",
  "terminal_signal",
  "terminal_close",
  "terminal_list",
] as const;

/** 上游 `@deepseek-ai/dsh-terminal-panel` 注册的两个用户终端只读工具。 */
const USER_TERMINAL_TOOLS = ["user_terminal_list", "user_terminal_read"] as const;

/**
 * 三个只要求**面在场**的替身：本 spec 不开终端（面板行把 `terminalController` 的两个方法与
 * `sandboxPolicy.resolve` 都放在闭包里，装配期不读成员）。
 *
 * 不给真行：真 `terminalController` 行（`@morlay/dsh-shell` 的 `TerminalDefault`）要 `subprocess` /
 * `sandboxPolicy` / `workingDirectory` / `typert` 四条，而这里要验的是本包三条行的接线，不是终端怎么起进程。
 * 替身照样按**契约令牌**注入：`TerminalEndpoint` 就是那一行的令牌（面板行注的就是它）。
 */
const FAKE_FACE = {};

/**
 * 一棵装得下终端三行的最小树：会话骨架（`agent` 目录要 `sessionProjections`）→ agent 骨架
 * （`tools` / `systemPrompt`）→ 三个替身面 → 终端自己。
 * @param root - 本次用例的临时根（数据根落在它下面）。
 * @returns provider 清单。
 */
function providersOf(root: string): ProviderList {
  return [
    { provide: AppEnv, useValue: createTestingAppEnv({ root }) },
    ...provideSessionPersistence(),
    ...provideSession(),
    ...provideSessionProjection(),
    ...provideAgent(),
    { provide: TerminalEndpoint, useValue: FAKE_FACE },
    { provide: SandboxPolicy, useValue: FAKE_FACE },
    { provide: WorkingDirectory, useValue: FAKE_FACE },
    ...provideTerminal(),
  ];
}

/**
 * 起一棵最小树，并把它登记到用例的收尾链上（失败也要卸载与删目录）。
 * @returns 装配好的应用与临时根。
 */
async function boot(): Promise<{ readonly app: App; readonly root: string }> {
  const root = await mkdtemp(join(tmpdir(), "dsh-terminal-"));
  const app = await bootstrapApplication({ providers: providersOf(root), timeoutMs: 120_000 });
  onTestFinished(async () => {
    await app.dispose();
    await rm(root, { recursive: true, force: true });
  });
  return { app, root };
}

/**
 * 这一个作用域里注册的工具名（读注册项，不选根注册表：本装配可能是 PTC 根）。
 * @param app - 装配好的应用。
 * @returns 工具名。
 */
function toolNamesOf(app: App): readonly string[] {
  return app
    .get(ToolRegistrations)
    .getAll()
    .map((tool) => tool.name);
}

describe("终端的宿主半", () => {
  test(
    "装得起来：注册表在、面板行注册了后端、工具行与面板行的工具都在",
    { timeout: 120_000 },
    async () => {
      const { app } = await boot();
      // 注册表行发布的是上游自己的服务名 `terminals`，面板行与工具行都注它：缺它两行装配期就点名。
      const terminals = app.get(Terminals);
      expect(terminals).toBeDefined();
      // 面板行的产物：后端注册（`registerBackend`）。没有一个后端，注册表就是一个永远开不出终端的空壳。
      expect(terminals.listBackends().length, "面板行没把侧栏终端后端挂上来").toBeGreaterThan(0);
      // 工具行的六个 PTY 工具 + 面板行的两个用户终端只读工具：缺一个就是模型少一件能力。
      expect(toolNamesOf(app)).toEqual(
        expect.arrayContaining([...PTY_TOOLS, ...USER_TERMINAL_TOOLS]),
      );
    },
  );

  test(
    "卸载干净：第一次 dispose 撤销了注册，第二次装起来后端与工具仍在",
    { timeout: 120_000 },
    async () => {
      const root = await mkdtemp(join(tmpdir(), "dsh-terminal-"));
      const first = await bootstrapApplication({
        providers: providersOf(root),
        timeoutMs: 120_000,
      });
      expect(toolNamesOf(first)).toEqual(expect.arrayContaining([...PTY_TOOLS]));
      await first.dispose();
      // 第二次能装起来 = 第一次真的撤销了它注册的一切（注册项不撤销时这里会撞名或读到半死状态）。
      const second = await bootstrapApplication({
        providers: providersOf(root),
        timeoutMs: 120_000,
      });
      onTestFinished(async () => {
        await second.dispose();
        await rm(root, { recursive: true, force: true });
      });
      expect(second.get(Terminals).listBackends().length).toBeGreaterThan(0);
      expect(toolNamesOf(second)).toEqual(
        expect.arrayContaining([...PTY_TOOLS, ...USER_TERMINAL_TOOLS]),
      );
    },
  );
});
