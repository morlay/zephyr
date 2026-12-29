// 异步提问工具的宿主闭环：立即返回 pending、通知索引有记录、回答把答案投到原会话、跳过 settle。
//
// 起的是真栈（真 agent 域 + 真循环 + 真沙箱策略 + 上游 userQuestions 队列），原装 `ToolAskUser` 剔掉。
import { bootstrapApplication, configure, provide, without } from "@morlay/zephyr";
import { AppEnv, RemoteHandlersDefault } from "@morlay/zephyr-app";
import { describe, expect, test, type AppEnvFixture } from "@morlay/zephyr-app/testing";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { provideSessionPersistence } from "@morlay/dsh-session-persistence";
import { provideAgent, WorkingDirectoryDefault } from "@morlay/dsh-agent";
import { Agents } from "@morlay/dsh-agent/contract";
import { ToolCallId } from "@morlay/dsh-agent/server";
import { provideAgentLoop } from "@morlay/dsh-agent-loop";
import { SandboxPolicyDefault, provideSandbox } from "@morlay/dsh-sandbox";
import { TerminalDefault, provideShellServer } from "@morlay/dsh-shell/server";
import { provideSubprocess } from "@morlay/dsh-subprocess/server";
import { ToolAskUser } from "@morlay/dsh-permission";
import { providePermission } from "@morlay/dsh-permission/server";
import { executeToolFixture } from "@deepseek-ai/dsh-tool-testkit";
import { provideNotifications } from "@morlay/notifications";
import { NotificationId, Notifications } from "@morlay/notifications/contract";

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

describe("异步提问（统一消息中心 · 宿主半）", () => {
  test(
    "ask_user_question 立即返回 pending，通知索引记下问题",
    { timeout: 30_000 },
    async ({ appEnv }) => {
      const app = await boot(appEnv);
      const { agent } = await app.get(Agents).create({
        sessionId: SessionId("notify-ask"),
        meta: { cwd: appEnv.values.dataDir },
      });

      const result = await executeToolFixture(agent.ctx, {
        signal,
        callId: ToolCallId("call-notify-ask"),
        name: "ask_user_question",
        agent,
        arguments: {
          questions: [
            { id: "q1", question: "要发布吗？", header: "确认", options: [{ label: "先别发" }] },
          ],
        },
      });

      expect(result.isError).toBe(false);
      const text = result.content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join("");
      expect(text).toContain("\"pending\":true");
      expect(text).toContain("call-notify-ask");

      const records = await app.get(Notifications).list();
      expect(records).toHaveLength(1);
      expect(records[0]?.id).toBe("call-notify-ask");
      expect(records[0]?.kind).toBe("question");
      expect(records[0]?.state).toBe("pending");
      expect(records[0]?.sessionId).toBe("notify-ask");
    },
  );

  test(
    "离线回答排队等补投；跳过把待答标成 skipped；忽略仍可答；不在可答列表的在线回答报错",
    { timeout: 30_000 },
    async ({ appEnv }) => {
      const app = await boot(appEnv);
      const notifications = app.get(Notifications);
      const offline = SessionId("notify-offline");

      // 离线（没有 live agent）：答案只排队，状态仍 pending。
      await notifications.record(offline, ToolCallId("call-offline"), [
        { id: "q1", question: "要发布吗？" },
      ]);
      const queued = await notifications.answer(NotificationId("call-offline"), [
        { id: "q1", selected: ["先别发"] },
      ]);
      expect(queued.state).toBe("pending");
      expect(queued.pendingAnswer).toEqual([{ id: "q1", selected: ["先别发"] }]);

      // 跳过：待答 → skipped，之后不再接受回答。
      await notifications.record(offline, ToolCallId("call-skip"), [
        { id: "q2", question: "还有别的吗？" },
      ]);
      await notifications.skipSession(offline);
      const records = await notifications.list();
      const skipped = records.find((record) => record.id === "call-skip");
      expect(skipped?.state).toBe("skipped");
      await expect(
        notifications.answer(NotificationId("call-skip"), [{ id: "q2", selected: [] }]),
      ).rejects.toThrow(/不再接受回答/);

      // 忽略：不再提示，仍可答（离线时照样排队）。
      await notifications.record(offline, ToolCallId("call-ignore"), [
        { id: "q3", question: "还要吗？" },
      ]);
      expect((await notifications.ignore(NotificationId("call-ignore"))).state).toBe("ignored");
      const queuedAfterIgnore = await notifications.answer(NotificationId("call-ignore"), [
        { id: "q3", selected: ["要"] },
      ]);
      expect(queuedAfterIgnore.state).toBe("ignored");
      expect(queuedAfterIgnore.pendingAnswer).toEqual([{ id: "q3", selected: ["要"] }]);

      // 在线但投影里没有这个问题（没经工具调用写事件）：上游 `answer` 返回 false，这里报错且状态不变。
      const live = SessionId("notify-live");
      await app.get(Agents).create({ sessionId: live, meta: { cwd: appEnv.values.dataDir } });
      await notifications.record(live, ToolCallId("call-live"), [
        { id: "q4", question: "在线吗？" },
      ]);
      await expect(
        notifications.answer(NotificationId("call-live"), [{ id: "q4", selected: ["在"] }]),
      ).rejects.toThrow(/不在可答列表/);
      const stillPending = (await notifications.list()).find(
        (record) => record.id === "call-live",
      );
      expect(stillPending?.state).toBe("pending");
    },
  );
});