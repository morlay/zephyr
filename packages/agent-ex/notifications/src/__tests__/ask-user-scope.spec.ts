// 回归：两个会话（两个 agent）各装一份 `@AgentScoped()` 的工具行——注册落在各自的 agent，不撞根层。
//
// 钉住的 bug：`inject(Tools)` 拿到的是应用根的实例，`tools.register(...)` 落到根作用域（scope undefined），
// 于是第二个 agent 再装同一行就撞 `tool "ask_user_question" is already registered`。
import { bootstrapApplication, configure, provide, without } from "@morlay/zephyr";
import { AppEnv, RemoteHandlersDefault } from "@morlay/zephyr-app";
import { describe, expect, test, type AppEnvFixture } from "@morlay/zephyr-app/testing";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { provideSessionPersistence } from "@morlay/dsh-session-persistence";
import { provideAgent, WorkingDirectoryDefault } from "@morlay/dsh-agent";
import { Agents, ToolRegistrations } from "@morlay/dsh-agent/contract";
import { ToolCallId } from "@morlay/dsh-agent/server";
import { provideAgentLoop } from "@morlay/dsh-agent-loop";
import { SandboxPolicyDefault, provideSandbox } from "@morlay/dsh-sandbox";
import { TerminalDefault, provideShellServer } from "@morlay/dsh-shell/server";
import { provideSubprocess } from "@morlay/dsh-subprocess/server";
import { ToolAskUser } from "@morlay/dsh-permission";
import { providePermission } from "@morlay/dsh-permission/server";
import { executeToolFixture } from "@deepseek-ai/dsh-tool-testkit";
import { provideNotifications } from "@morlay/notifications";
import { Notifications } from "@morlay/notifications/contract";

const signal = new AbortController().signal;

/** 提问域（剔掉原装工具）+ 异步提问工具 + 真 agent 栈。 */
async function boot(appEnv: AppEnvFixture) {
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
      ...providePermission(without(ToolAskUser)),
      ...provideNotifications(),
    ],
    timeoutMs: 30_000,
  });
  appEnv.onCleanup(() => app.dispose().catch(() => {}));
  return app;
}

describe("per-agent 工具行（统一消息中心）", () => {
  test(
    "两个会话各建一个 agent 不冲突，各自的工具面都有 ask_user_question / close_user_questions",
    { timeout: 30_000 },
    async ({ appEnv }) => {
      const app = await boot(appEnv);
      const agents = app.get(Agents);
      const first = await agents.create({
        sessionId: SessionId("notify-scope-first"),
        meta: { cwd: appEnv.values.dataDir },
      });
      const second = await agents.create({
        sessionId: SessionId("notify-scope-second"),
        meta: { cwd: appEnv.values.dataDir },
      });

      const registrations = app.get(ToolRegistrations);
      // 根层（不带 scope 的视图）**没有**这两件：它们是 per-agent 注册，不是根行注册。
      const rootNames = registrations.getAll().map((tool) => tool.name);
      expect(rootNames).not.toContain("ask_user_question");
      expect(rootNames).not.toContain("close_user_questions");
      for (const { agent } of [first, second]) {
        const names = registrations.getAll(agent).map((tool) => tool.name);
        expect(names, `会话 ${agent.session.id} 的工具面`).toContain("ask_user_question");
        expect(names, `会话 ${agent.session.id} 的工具面`).toContain("close_user_questions");
      }

      // 第二份注册也真能跑：问题登记在第二个会话上。
      const result = await executeToolFixture(second.agent.ctx, {
        signal,
        callId: ToolCallId("call-notify-scope-second"),
        name: "ask_user_question",
        agent: second.agent,
        arguments: { questions: [{ id: "q1", question: "第二个会话也能提问吗？" }] },
      });
      expect(result.isError).toBe(false);
      const recorded = (await app.get(Notifications).list()).find(
        (record) => record.id === "call-notify-scope-second",
      );
      expect(recorded?.sessionId).toBe("notify-scope-second");

      // 关闭工具同样可用：把刚登记的那条关掉。
      const closed = await executeToolFixture(second.agent.ctx, {
        signal,
        callId: ToolCallId("call-notify-scope-second-close"),
        name: "close_user_questions",
        agent: second.agent,
        arguments: { ids: ["call-notify-scope-second"] },
      });
      expect(closed.isError).toBe(false);
      const afterClose = (await app.get(Notifications).list()).find(
        (record) => record.id === "call-notify-scope-second",
      );
      expect(afterClose?.state).toBe("closed");
    },
  );
});
