// 工作区环境的目录授权：会话跟随的默认环境里，主目录之外的目录在下一次 turn 直接成为可写根——
// 工作区添加 / 编辑文件夹之后不必再逐次授权。
//
// 观察面是 `sandboxPolicy.resolve({ session })` 的 `additionalWritableRoots`：文件围栏与进程沙箱都按它
// 放行新目录，它在这里出现就是「不需要重复授权」的判据。
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MessageId } from "@deepseek-ai/dsh-llm";
import type { UserMessage } from "@deepseek-ai/dsh-llm/types";
import { AppEnv, RemoteHandlersDefault } from "@morlay/zephyr-app";
import { bootstrapApplication, configure, provide, without } from "@morlay/zephyr";
import { describe, expect, test, type TestingAppEnv } from "@morlay/zephyr-app/testing";
import { provideAgent, WorkingDirectoryDefault } from "@morlay/dsh-agent";
import { Agents, Llm } from "@morlay/dsh-agent/contract";
import { FakeLlmAdapter } from "@morlay/dsh-agent/testing";
import { provideAgentLoop } from "@morlay/dsh-agent-loop";
import { SandboxPolicyDefault, provideSandbox } from "@morlay/dsh-sandbox";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";
import { SessionId } from "@morlay/dsh-session/contract";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { provideSessionPersistence } from "@morlay/dsh-session-persistence";
import { TerminalDefault, provideShellServer } from "@morlay/dsh-shell/server";
import { provideSubprocess } from "@morlay/dsh-subprocess/server";
import { WorkspaceRegistry } from "@morlay/dsh-workspace/contract";
import { FakeWorkspaceRegistry } from "@morlay/dsh-workspace/testing";
import { SessionEnvironment } from "../session-environment.service.ts";

/** 两个真实物理目录：主目录与要授权的另一个目录（macOS 的 tmpdir 是符号链接，先 realpath）。 */
async function scratch(): Promise<{ main: string; other: string; base: string }> {
  const base = await realpath(await mkdtemp(join(tmpdir(), "dsh-ws-environment-")));
  const main = join(base, "main");
  const other = join(base, "other");
  await mkdir(main);
  await mkdir(other);
  return { main, other, base };
}

/** 起真 agent 域 + 真循环 + 沙箱策略 + 会话环境行（注册表用 `FakeWorkspaceRegistry`）。 */
async function boot(appEnv: TestingAppEnv, registry: FakeWorkspaceRegistry) {
  const app = await bootstrapApplication({
    providers: [
      ...provideSession(),
      ...provideSessionProjection(),
      ...provideSessionPersistence(),
      { provide: AppEnv, useValue: appEnv },
      RemoteHandlersDefault,
      ...provideAgent(),
      ...provideSubprocess(),
      ...provideShellServer(without(TerminalDefault)),
      ...provideSandbox(
        configure(SandboxPolicyDefault, {
          mode: "workspace-write",
          workspaceRoot: appEnv.values.dataDir,
        }),
      ),
      ...provide([WorkingDirectoryDefault])(),
      ...provideAgentLoop(),
      { provide: WorkspaceRegistry, useValue: registry },
      SessionEnvironment,
    ],
  });
  app.get(Llm).registerAdapter(["deepseek-official"], new FakeLlmAdapter());
  return app;
}

/** 让一条会话在一个目录里跑一轮：turn 起点记录环境并把环境的其他目录注册成可写根。 */
async function runTurn(
  app: Awaited<ReturnType<typeof boot>>,
  sessionId: ReturnType<typeof SessionId>,
  cwd: string,
): Promise<string[]> {
  const { agent } = await app.get(Agents).create({
    sessionId,
    agentOptions: { provider: "deepseek-official", model: "deepseek-flash" },
    meta: { cwd },
  });
  agent.send(
    {
      id: MessageId("m1"),
      role: "user",
      content: [{ type: "text", text: "你好" }],
      source: { kind: "user" },
    } satisfies UserMessage,
    "next-turn",
    true,
  );
  await agent.whenIdle();
  const policy = app.get(SandboxPolicy).resolve({ session: agent.session });
  return [...(policy.additionalWritableRoots ?? [])];
}

describe("工作区环境的目录授权", () => {
  test(
    "环境里主目录之外的目录在下一个 turn 成为可写根",
    { timeout: 60_000 },
    async ({ appEnv }) => {
      const { main, other, base } = await scratch();
      try {
        const registry = new FakeWorkspaceRegistry();
        const workspace = registry.seed(main);
        await registry.environments.setResources(workspace.defaultEnvironmentId, [
          { kind: "dir", path: main },
          { kind: "dir", path: other },
        ]);
        const sessionId = SessionId("s-environment-other");
        await workspace.attachSession(sessionId);
        const app = await boot(appEnv, registry);
        try {
          expect(await runTurn(app, sessionId, main)).toEqual([other]);
        } finally {
          await app.dispose();
        }
      } finally {
        await rm(base, { recursive: true, force: true });
      }
    },
  );

  test(
    "环境只有主目录（或会话不归属任何工作区）时不追加可写根",
    { timeout: 60_000 },
    async ({ appEnv }) => {
      const { main, base } = await scratch();
      try {
        const registry = new FakeWorkspaceRegistry();
        registry.seed(main);
        const app = await boot(appEnv, registry);
        try {
          expect(await runTurn(app, SessionId("s-environment-main-only"), main)).toEqual([]);
        } finally {
          await app.dispose();
        }
      } finally {
        await rm(base, { recursive: true, force: true });
      }
    },
  );
});
