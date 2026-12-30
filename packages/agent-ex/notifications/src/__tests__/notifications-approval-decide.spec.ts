// 审批决定（宿主半端到端）：真 agent 触发审批挂起 → 条目落库（`approval/asked`）→ `decide(id, decision)`
// → 挂起消失、`Approval.request` 拿到决定、条目转 `approved` / `rejected` 且已读、日志写完 asked + decided 那一对。
//
// 装配是整套真的：真 agent 栈 + 权限（`Approval` 本体）+ wire 网关（转发事件源把 `approval/request` 挂起来）+
// 通知域行（含 `NotificationsBridge` 的三条接线）；不替身任何一行。
import { bootstrapApplication, configure, provide, without, type App } from "@morlay/zephyr";
import { AppEnv } from "@morlay/zephyr-app";
import {
  describe,
  expect,
  provideApiGateway,
  provideTypert,
  test,
  type AppEnvFixture,
} from "@morlay/zephyr-app/testing";
import { vi } from "vitest";
import { Agents, ToolCallId } from "@morlay/dsh-agent/contract";
import { provideAgent, WorkingDirectoryDefault } from "@morlay/dsh-agent";
import { provideAgentLoop } from "@morlay/dsh-agent-loop";
import { SandboxPolicyDefault, provideSandbox } from "@morlay/dsh-sandbox";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { provideSessionPersistence } from "@morlay/dsh-session-persistence";
import { TerminalDefault, provideShellServer } from "@morlay/dsh-shell/server";
import { provideSubprocess } from "@morlay/dsh-subprocess/server";
import { ToolAskUser } from "@morlay/dsh-permission";
import { Approval } from "@morlay/dsh-permission/contract";
import { providePermission } from "@morlay/dsh-permission/server";
import { TypertGateway } from "@morlay/zephyr-app/contract";
import { provideNotifications } from "@morlay/notifications";
import {
  NotificationId,
  Notifications,
  type ApprovalNotification,
} from "@morlay/notifications/contract";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 会话日志里某类事件的 data（按结构读：审批事件类型不在这份程序的事件联合里）。 */
function eventsOfType(
  events: readonly unknown[],
  type: string,
): readonly Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const event of events) {
    const row: unknown = event;
    if (!isRecord(row) || row.type !== type) continue;
    const data: unknown = row.data;
    if (isRecord(data)) out.push(data);
  }
  return out;
}

/** 一份装配：真 agent 栈 + 权限 + 网关（有转发事件源）+ 通知域行。 */
async function boot(
  appEnv: AppEnvFixture,
  options: { readonly gateway?: boolean } = {},
): Promise<App> {
  const app = await bootstrapApplication({
    providers: [
      ...provideSession(),
      ...provideSessionProjection(),
      ...provideSessionPersistence(),
      { provide: AppEnv, useValue: appEnv },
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
      ...(options.gateway === false ? [] : [...provideTypert(), ...provideApiGateway()]),
      ...provideNotifications(),
    ],
    timeoutMs: 30_000,
  });
  appEnv.onCleanup(() => app.dispose().catch(() => {}));
  return app;
}

/** 建一个开了 turn 的真 agent（`Approval.request` 要在 turn 内才问）。 */
async function agentOf(app: App, appEnv: AppEnvFixture, id: string) {
  const created = await app.get(Agents).create({
    sessionId: SessionId(id),
    meta: { cwd: appEnv.values.dataDir },
  });
  created.agent.session.append("turn/start", { turn: 0 });
  return created.agent;
}

/** 等网关挂起项到 `count` 条（转发事件源是异步消费的）。 */
async function waitPending(app: App, count: number): Promise<void> {
  await vi.waitFor(
    () => expect(app.get(TypertGateway).getPendingRemoteEvents().length).toBe(count),
    { timeout: 5_000 },
  );
}

/** 等审批条目落库（`approval/asked` 经桥接写入是异步的）。 */
async function waitApprovals(app: App, count: number): Promise<readonly ApprovalNotification[]> {
  const notifications = app.get(Notifications);
  await vi.waitFor(
    async () => {
      const approvals = (await notifications.list()).filter(
        (record): record is ApprovalNotification => record.kind === "approval",
      );
      expect(approvals).toHaveLength(count);
    },
    { timeout: 5_000 },
  );
  return (await notifications.list()).filter(
    (record): record is ApprovalNotification => record.kind === "approval",
  );
}

describe("审批条目与决定（宿主半）", { timeout: 60_000 }, () => {
  test("挂起落条目、批准一次：挂起消失、Approval.request 得 allowed-once、条目转 approved 且已读", async ({
    appEnv,
  }) => {
    const app = await boot(appEnv);
    const agent = await agentOf(app, appEnv, "decide-allow");
    const gateway = app.get(TypertGateway);
    const pending = app.get(Approval).request({
      agent,
      toolName: "bash",
      callId: ToolCallId("call-allow"),
      reason: "要跑一条命令",
    });
    await waitPending(app, 1);

    // 条目由 `approval/asked` 落库：id 是带审批请求 id 的品牌身份，target 指向这条挂起请求。
    const [record] = await waitApprovals(app, 1);
    expect(record?.state).toBe("pending");
    expect(record?.read).toBe(false);
    expect(record?.toolName).toBe("bash");
    expect(record?.reason).toBe("要跑一条命令");
    expect(record?.sessionId).toBe("decide-allow");
    expect(record?.target).toEqual({
      agentId: "decide-allow",
      event: "approval/request",
      callId: "call-allow",
    });
    if (record === undefined) throw new Error("应当落到一条审批条目");

    const decided = await app.get(Notifications).decide(record.id, "allowed-once");
    expect(decided.state).toBe("approved");
    expect(decided.decision).toBe("allowed-once");
    expect(decided.read).toBe(true);
    expect(gateway.getPendingRemoteEvents()).toEqual([]);
    await expect(pending).resolves.toBe("allowed-once");
    const events = await agent.session.readEvents();
    const asked = eventsOfType(events, "approval/asked");
    const decidedEvents = eventsOfType(events, "approval/decided");
    expect(asked).toHaveLength(1);
    expect(decidedEvents).toHaveLength(1);
    expect(decidedEvents[0]?.outcome).toBe("allowed-once");
    expect(decidedEvents[0]?.id, "decided 与 asked 是同一对（同一个审批 id）").toBe(asked[0]?.id);
  });

  test("拒绝：Approval.request 得 rejected、条目转 rejected 且已读", async ({ appEnv }) => {
    const app = await boot(appEnv);
    const agent = await agentOf(app, appEnv, "decide-reject");
    const gateway = app.get(TypertGateway);
    const pending = app.get(Approval).request({
      agent,
      toolName: "bash",
      callId: ToolCallId("call-reject"),
    });
    await waitPending(app, 1);
    const [record] = await waitApprovals(app, 1);
    if (record === undefined) throw new Error("应当落到一条审批条目");

    const decided = await app.get(Notifications).decide(record.id, "rejected");
    expect(decided.state).toBe("rejected");
    expect(decided.decision).toBe("rejected");
    expect(decided.read).toBe(true);
    expect(gateway.getPendingRemoteEvents()).toEqual([]);
    await expect(pending).resolves.toBe("rejected");
    const decidedEvents = eventsOfType(await agent.session.readEvents(), "approval/decided");
    expect(decidedEvents.map((event) => event.outcome)).toEqual(["rejected"]);
  });

  test("同一个 agent 两条挂起：各有自己的条目，按条目身份逐条决定", async ({ appEnv }) => {
    const app = await boot(appEnv);
    const agent = await agentOf(app, appEnv, "decide-two");
    const gateway = app.get(TypertGateway);
    const approval = app.get(Approval);
    const first = approval.request({ agent, toolName: "bash", callId: ToolCallId("call-1") });
    const second = approval.request({ agent, toolName: "write", callId: ToolCallId("call-2") });
    await waitPending(app, 2);
    const approvals = await waitApprovals(app, 2);
    const secondRecord = approvals.find((record) => record.callId === "call-2");
    const firstRecord = approvals.find((record) => record.callId === "call-1");
    if (firstRecord === undefined || secondRecord === undefined)
      throw new Error("应当有两条审批条目");
    expect(firstRecord.id).not.toBe(secondRecord.id);

    // 决定第二条：第一条还挂着。
    await app.get(Notifications).decide(secondRecord.id, "rejected");
    expect(gateway.getPendingRemoteEvents().length).toBe(1);
    await expect(second).resolves.toBe("rejected");
    let settled = false;
    const markSettled = (): boolean => {
      settled = true;
      return true;
    };
    void first.then(markSettled, markSettled);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(settled, "没点名的那条还挂着").toBe(false);
    const events = await agent.session.readEvents();
    const asked = eventsOfType(events, "approval/asked");
    const decidedEvents = eventsOfType(events, "approval/decided");
    expect(asked.map((event) => event.callId)).toEqual(["call-1", "call-2"]);
    expect(decidedEvents.map((event) => event.id)).toEqual([asked[1]?.id]);

    // 再把第一条决定掉：挂起表清空。
    await app.get(Notifications).decide(firstRecord.id, "allowed-once");
    expect(gateway.getPendingRemoteEvents()).toEqual([]);
    await expect(first).resolves.toBe("allowed-once");
  });

  test("已不在挂起（决定过 / 从未挂起）：报带原因的错误，残影标 expired；非审批条目也报错", async ({
    appEnv,
  }) => {
    const app = await boot(appEnv);
    const agent = await agentOf(app, appEnv, "decide-gone");
    const notifications = app.get(Notifications);

    // 从未挂起：不知道条目 id（不存在）→ 报「没有通知」。
    await expect(
      notifications.decide(NotificationId("approval:no-such-approval"), "rejected"),
    ).rejects.toThrow(/没有通知/);

    const pending = app.get(Approval).request({
      agent,
      toolName: "bash",
      callId: ToolCallId("call-gone"),
    });
    await waitPending(app, 1);
    const [record] = await waitApprovals(app, 1);
    if (record === undefined) throw new Error("应当落到一条审批条目");
    await notifications.decide(record.id, "rejected");
    await expect(pending).resolves.toBe("rejected");
    // 同一项再决定一次：条目已 rejected → 报已不在挂起。
    await expect(notifications.decide(record.id, "allowed-once")).rejects.toThrow(/已不在挂起/);

    // 提问条目不能被决定。
    await notifications.record(SessionId("decide-question"), ToolCallId("call-question"), [
      { id: "q1", question: "要发布吗？" },
    ]);
    await expect(notifications.decide(NotificationId("call-question"), "rejected")).rejects.toThrow(
      /不是审批/,
    );
  });

  test("对账：挂起已不在的待批条目标 expired（重启后网关挂起表为空那一种）", async ({ appEnv }) => {
    const app = await boot(appEnv);
    const notifications = app.get(Notifications);
    // 直接落一条待批审批条目（模拟上一进程留下、网关挂起表里已经没有它）。
    const record = await notifications.recordApproval(SessionId("reconcile-ghost"), {
      approvalId: "ghost-approval",
      toolName: "bash",
      callId: ToolCallId("call-ghost"),
    });
    expect(record.state).toBe("pending");
    expect(record.read).toBe(false);

    const [reconciled] = (await notifications.list()).filter(
      (item): item is ApprovalNotification => item.kind === "approval",
    );
    expect(reconciled?.state).toBe("expired");
    expect(reconciled?.read, "过期条目不再要人注意（计入未读就永远亮着）").toBe(true);
    expect(reconciled?.decision).toBeUndefined();
  });

  test("没有网关的装配：决定报错（不静默成功）", async ({ appEnv }) => {
    const app = await boot(appEnv, { gateway: false });
    const notifications = app.get(Notifications);
    const record = await notifications.recordApproval(SessionId("decide-offline"), {
      approvalId: "offline-approval",
      toolName: "bash",
    });
    await expect(notifications.decide(record.id, "rejected")).rejects.toThrow(/没有网关/);
  });
});
