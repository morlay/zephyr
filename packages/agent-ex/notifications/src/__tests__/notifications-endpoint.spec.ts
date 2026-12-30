// `notifications` 组的 REST 面（真实 HTTP）：`/api/notifications/v1` 下六个操作的状态码与响应形状、
// 404 / 409 的错误映射，以及列表是一条 `items`（提问条目与审批条目同列，`kind` 判别）。
//
// 装配是整套真的：web + connection + api-group 载体 + typert + api-gateway（含转发事件源）+ 通知域行。
// 提问条目经真服务产生，审批条目经真 `Approval.request` 挂起（`approval/asked` 由桥接落库）——不替身任何一行。
import { bootstrapApplication, configure, provide, without, type App } from "@morlay/zephyr";
import { AppEnv } from "@morlay/zephyr-app";
import {
  configureWebStartup,
  describe,
  expect,
  provideApiGateway,
  provideApiGroups,
  provideConnection,
  provideTypert,
  provideWeb,
  test,
  WebServer,
  type AppEnvFixture,
} from "@morlay/zephyr-app/testing";
import { vi } from "vitest";
import { apiContractOf, isApiContract } from "@morlay/zephyr-app/api";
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
import { Notifications } from "@morlay/notifications/contract";
import {
  NotificationItemSchema,
  NotificationsEndpoint,
  NotificationsListValueSchema,
} from "@morlay/notifications/endpoint";
import { z } from "zod";

const BASE = "/api/notifications/v1";

// 统一错误体（`{ code, msg, errors[] }`）。
const FailureSchema = z.object({
  code: z.number(),
  msg: z.string(),
  errors: z.array(z.object({ code: z.string(), message: z.string() })),
});

/** 一份装配：真 agent 栈 + 权限（提问队列与审批）+ wire 宿主（web / 载体 / typert / 网关）+ 通知域行。 */
interface Host {
  readonly app: App;
  readonly appEnv: AppEnvFixture;
  readonly origin: string;
}

async function boot(appEnv: AppEnvFixture): Promise<Host> {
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
      // wire 宿主：顺序照 `provideFrameworkHost`（web → connection → 载体 → typert → 网关）。
      ...provideWeb(configureWebStartup({ port: 0 })),
      ...provideConnection(),
      ...provideApiGroups(),
      ...provideTypert(),
      ...provideApiGateway(),
      ...provideNotifications(),
    ],
    timeoutMs: 30_000,
  });
  appEnv.onCleanup(() => app.dispose().catch(() => {}));
  return { app, appEnv, origin: "http://127.0.0.1:" + String(app.get(WebServer).port) };
}

function call(host: Host, path: string, init?: RequestInit): Promise<Response> {
  return fetch(host.origin + BASE + path, init);
}

function post(host: Host, path: string, body?: unknown): Promise<Response> {
  return call(
    host,
    path,
    body === undefined
      ? { method: "POST" }
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
}

async function failureOf(response: Response): Promise<z.output<typeof FailureSchema>> {
  return FailureSchema.parse(await response.json());
}

/** 拉一次列表并解析。 */
async function listOf(host: Host): Promise<z.output<typeof NotificationsListValueSchema>> {
  const response = await call(host, "/items");
  expect(response.status).toBe(200);
  return NotificationsListValueSchema.parse(await response.json());
}

/** 等网关挂起到 `count` 条（转发事件源异步消费）。 */
async function waitPending(host: Host, count: number): Promise<void> {
  await vi.waitFor(
    () => expect(host.app.get(TypertGateway).getPendingRemoteEvents().length).toBe(count),
    { timeout: 5_000 },
  );
}

describe("notifications 的 REST 面", { timeout: 60_000 }, () => {
  test("契约是 notifications 组 v1：六条路由与资源表逐条相等", () => {
    expect(isApiContract(NotificationsEndpoint)).toBe(true);
    const meta = apiContractOf(NotificationsEndpoint);
    expect(meta.group).toEqual({ group: "notifications", version: "v1" });
    expect(
      meta.routes.map((route) => `${route.method} ${route.path} ${route.operationId}`),
    ).toEqual([
      "GET /items list",
      "POST /items/{itemId}/answer answer",
      "POST /items/{itemId}/ignore ignore",
      "POST /items/{itemId}/close close",
      "POST /items/{itemId}/read read",
      "POST /items/{itemId}/decide decide",
    ]);
  });

  test(
    "list：一条 items（提问条目与审批条目同列，kind 判别）",
    { timeout: 60_000 },
    async ({ appEnv }) => {
      const host = await boot(appEnv);
      const notifications = host.app.get(Notifications);
      // 一条离线提问条目（没有 live agent）。
      await notifications.record(SessionId("ep-a"), ToolCallId("call-a"), [
        { id: "q1", question: "要发布吗？" },
      ]);
      // 一条真挂起的审批（没有浏览器客户端，请求挂在网关里；`approval/asked` 经桥接落条目）。
      const created = await host.app.get(Agents).create({
        sessionId: SessionId("ep-approval"),
        meta: { cwd: appEnv.values.dataDir },
      });
      created.agent.session.append("turn/start", { turn: 0 });
      const pending = host.app.get(Approval).request({
        agent: created.agent,
        toolName: "bash",
        callId: ToolCallId("call-bash"),
        reason: "要跑一条命令",
      });
      void pending.catch(() => {});
      await waitPending(host, 1);

      // 审批条目由桥接异步落库：拉到为止（对账也会给缺的补上）。
      let value = await listOf(host);
      await vi.waitFor(
        async () => {
          value = await listOf(host);
          expect(value.items.some((item) => item.kind === "approval")).toBe(true);
        },
        { timeout: 5_000 },
      );
      const question = value.items.find((item) => item.kind === "question");
      expect(question).toMatchObject({
        id: "call-a",
        kind: "question",
        sessionId: "ep-a",
        state: "pending",
        read: false,
        questions: [{ id: "q1", question: "要发布吗？" }],
      });
      const approval = value.items.find((item) => item.kind === "approval");
      expect(approval).toMatchObject({
        kind: "approval",
        sessionId: "ep-approval",
        state: "pending",
        read: false,
        toolName: "bash",
        callId: "call-bash",
        reason: "要跑一条命令",
        target: { agentId: "ep-approval", event: "approval/request", callId: "call-bash" },
      });
      expect(approval?.id.startsWith("approval:"), "审批条目的身份带 approval: 前缀").toBe(true);
    },
  );

  test(
    "answer / ignore / read / close 只对提问条目有效（404 / 409 按契约翻译）",
    { timeout: 60_000 },
    async ({ appEnv }) => {
      const host = await boot(appEnv);
      const notifications = host.app.get(Notifications);
      // 一条离线提问（原会话没有 live agent）：作答只排队（`pendingAnswer`），状态仍待答。
      await notifications.record(SessionId("ep-answer"), ToolCallId("call-answer"), [
        { id: "q1", question: "要发布吗？" },
      ]);

      const answered = await post(host, "/items/call-answer/answer", {
        answers: [{ id: "q1", selected: ["先别发"] }],
      });
      expect(answered.status, await answered.clone().text()).toBe(200);
      const queued = NotificationItemSchema.parse(await answered.json());
      expect(queued.state).toBe("pending");
      expect(queued.kind).toBe("question");
      expect(queued.kind === "question" ? queued.pendingAnswer : undefined).toEqual([
        { id: "q1", selected: ["先别发"] },
      ]);

      // 关闭之后不再接受回答：服务抛错，端点上翻成 409。
      const closed = await post(host, "/items/call-answer/close");
      expect(closed.status).toBe(200);
      expect(NotificationItemSchema.parse(await closed.json()).state).toBe("closed");
      const again = await post(host, "/items/call-answer/answer", {
        answers: [{ id: "q1", selected: ["先别发"] }],
      });
      expect(again.status).toBe(409);
      expect(await failureOf(again)).toMatchObject({
        code: 409,
        errors: [{ code: "NOTIFICATION_NOT_ANSWERABLE" }],
      });

      // 另一条离线提问：忽略 / 已读 / 关闭各自转发到服务并反映状态。
      await notifications.record(SessionId("ep-actions"), ToolCallId("call-actions"), [
        { id: "q2", question: "还有别的吗？" },
      ]);

      const ignored = await post(host, "/items/call-actions/ignore");
      expect(ignored.status).toBe(200);
      expect(NotificationItemSchema.parse(await ignored.json()).state).toBe("ignored");

      const read = await post(host, "/items/call-actions/read");
      expect(read.status).toBe(200);
      expect(NotificationItemSchema.parse(await read.json()).read).toBe(true);

      const closedSecond = await post(host, "/items/call-actions/close");
      expect(closedSecond.status).toBe(200);
      expect(NotificationItemSchema.parse(await closedSecond.json()).state).toBe("closed");

      // 不存在的通知 → 404。
      const missing = await post(host, "/items/no-such-item/read");
      expect(missing.status).toBe(404);
      expect(await failureOf(missing)).toMatchObject({
        code: 404,
        errors: [{ code: "NOTIFICATION_NOT_FOUND" }],
      });

      // 审批条目不做作答 / 忽略 / 关闭（只走 decide）→ 409。
      const created = await host.app.get(Agents).create({
        sessionId: SessionId("ep-answer-approval"),
        meta: { cwd: appEnv.values.dataDir },
      });
      created.agent.session.append("turn/start", { turn: 0 });
      const pending = host.app.get(Approval).request({
        agent: created.agent,
        toolName: "bash",
        callId: ToolCallId("call-answer-approval"),
      });
      void pending.catch(() => {});
      await waitPending(host, 1);
      let approvalId = "";
      await vi.waitFor(
        async () => {
          const items = (await listOf(host)).items;
          const approval = items.find((item) => item.kind === "approval");
          expect(approval).toBeDefined();
          approvalId = approval?.id ?? "";
        },
        { timeout: 5_000 },
      );
      const answerApproval = await post(host, `/items/${approvalId}/answer`, {
        answers: [{ id: "q1", selected: [] }],
      });
      expect(answerApproval.status).toBe(409);
      expect(await failureOf(answerApproval)).toMatchObject({
        code: 409,
        errors: [{ code: "NOTIFICATION_NOT_ANSWERABLE" }],
      });
    },
  );

  test(
    "POST /items/{itemId}/decide：批准 / 拒绝都结算挂起项（条目转结果态），再决定 409",
    { timeout: 60_000 },
    async ({ appEnv }) => {
      const host = await boot(appEnv);
      const gateway = host.app.get(TypertGateway);
      const approval = host.app.get(Approval);

      // 批准一次：先挂起一条，列表里看得到它的待批条目。
      const allowAgent = await host.app.get(Agents).create({
        sessionId: SessionId("ep-allow"),
        meta: { cwd: appEnv.values.dataDir },
      });
      allowAgent.agent.session.append("turn/start", { turn: 0 });
      const allowPending = approval.request({
        agent: allowAgent.agent,
        toolName: "bash",
        callId: ToolCallId("call-allow"),
        reason: "要跑一条命令",
      });
      await waitPending(host, 1);
      let allowId = "";
      await vi.waitFor(
        async () => {
          const items = (await listOf(host)).items;
          const item = items.find(
            (entry) => entry.kind === "approval" && entry.callId === "call-allow",
          );
          expect(item).toBeDefined();
          allowId = item?.id ?? "";
        },
        { timeout: 5_000 },
      );

      const allowed = await post(host, `/items/${allowId}/decide`, { decision: "allowed-once" });
      expect(allowed.status, await allowed.clone().text()).toBe(204);
      await expect(allowPending).resolves.toBe("allowed-once");
      const afterAllow = await listOf(host);
      expect(afterAllow.items.find((item) => item.id === allowId)).toMatchObject({
        kind: "approval",
        state: "approved",
        decision: "allowed-once",
        read: true,
      });

      // 同一项再决定一次：已不在挂起 → 409。
      const gone = await post(host, `/items/${allowId}/decide`, { decision: "rejected" });
      expect(gone.status).toBe(409);
      expect(await failureOf(gone)).toMatchObject({
        code: 409,
        errors: [{ code: "NOTIFICATION_NOT_DECIDABLE" }],
      });

      // 拒绝：另一个会话的一条。
      const rejectAgent = await host.app.get(Agents).create({
        sessionId: SessionId("ep-reject"),
        meta: { cwd: appEnv.values.dataDir },
      });
      rejectAgent.agent.session.append("turn/start", { turn: 0 });
      const rejectPending = approval.request({
        agent: rejectAgent.agent,
        toolName: "write",
        callId: ToolCallId("call-reject"),
      });
      await waitPending(host, 1);
      let rejectId = "";
      await vi.waitFor(
        async () => {
          const items = (await listOf(host)).items;
          const item = items.find(
            (entry) => entry.kind === "approval" && entry.callId === "call-reject",
          );
          expect(item).toBeDefined();
          rejectId = item?.id ?? "";
        },
        { timeout: 5_000 },
      );
      const rejected = await post(host, `/items/${rejectId}/decide`, { decision: "rejected" });
      expect(rejected.status, await rejected.clone().text()).toBe(204);
      await expect(rejectPending).resolves.toBe("rejected");
      const afterReject = await listOf(host);
      expect(afterReject.items.find((item) => item.id === rejectId)).toMatchObject({
        kind: "approval",
        state: "rejected",
        decision: "rejected",
        read: true,
      });
      expect(gateway.getPendingRemoteEvents()).toEqual([]);

      // 提问条目不能被决定 → 409；不存在的条目 → 404。
      await host.app
        .get(Notifications)
        .record(SessionId("ep-decide-q"), ToolCallId("call-decide-q"), [
          { id: "q1", question: "要发布吗？" },
        ]);
      const notApproval = await post(host, "/items/call-decide-q/decide", { decision: "rejected" });
      expect(notApproval.status).toBe(409);
      expect(await failureOf(notApproval)).toMatchObject({
        code: 409,
        errors: [{ code: "NOTIFICATION_NOT_DECIDABLE" }],
      });
      const missing = await post(host, "/items/approval:no-such/decide", { decision: "rejected" });
      expect(missing.status).toBe(404);
    },
  );
});
