// 浏览器侧的调用面：`NotificationsApi` → `apiClient`（假 fetch 注入，接缝外侧）。
//
// 判据是「URL / 方法 / 请求体与契约对齐」：六个操作打到 `/api/notifications/v1`，路径参数做 URL 编码，
// 非 2xx 抛 `ResponseError`（状态码、统一错误体与文案都在）。
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { ResponseError } from "@morlay/zephyr-app/api";
import { ClientConnectionDefault, provideClientConnection } from "@morlay/zephyr-app/ui";
import { describe, expect, test } from "@morlay/zephyr-app/testing";
import { onTestFinished } from "vitest";
import { NotificationsApi } from "../ui/notifications.api.ts";

const HOST = "http://127.0.0.1:7331";
const BASE = HOST + "/api/notifications/v1";

/** 一次真的发出去了的请求。 */
interface RecordedCall {
  readonly url: string;
  readonly method: string;
  readonly body: string | undefined;
}

/** 假 fetch：记下每次调用，响应由 `respond` 给。 */
function recorderOf(respond: (call: RecordedCall) => Response): {
  readonly fetch: typeof globalThis.fetch;
  readonly calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const doFetch: typeof globalThis.fetch = (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const request = init ?? {};
    const call: RecordedCall = {
      url,
      method: request.method ?? "GET",
      body: typeof request.body === "string" ? request.body : undefined,
    };
    calls.push(call);
    return Promise.resolve(respond(call));
  };
  return { fetch: doFetch, calls };
}

/** 把一个 JSON 体包成响应。 */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** 一条提问条目的 wire 形状（响应体）。 */
const QUESTION = {
  id: "call-1",
  kind: "question",
  sessionId: "s1",
  questions: [{ id: "q1", question: "要发布吗？" }],
  state: "pending",
  createdAt: 1,
  read: false,
};

/** 一条审批条目的 wire 形状（响应体）。 */
const APPROVAL = {
  id: "approval:a-1",
  kind: "approval",
  sessionId: "s1",
  state: "pending",
  createdAt: 2,
  read: false,
  toolName: "bash",
  callId: "call-9",
  reason: "要跑一条命令",
  target: { agentId: "s1", event: "approval/request", callId: "call-9" },
};

/**
 * 起一份浏览器半的最小装配：真 `ClientConnection`（给了 origin）+ `NotificationsApi`。
 * @param fetch - 注入的假 fetch（`NotificationsApi#fetch`，第一次调用前替换）。
 * @returns 调用面。
 */
async function boot(fetch: typeof globalThis.fetch): Promise<NotificationsApi> {
  const app = await bootstrapApplication({
    providers: [
      ...provideClientConnection(configure(ClientConnectionDefault, { origin: HOST })),
      NotificationsApi,
    ],
    timeoutMs: 10_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  const api = app.get(NotificationsApi);
  api.fetch = fetch;
  return api;
}

describe("NotificationsApi 走 REST（/api/notifications/v1）", () => {
  test("list：GET /items，一条 items（两种 kind 同列）原样回来", async () => {
    const recorder = recorderOf(() => jsonResponse({ items: [QUESTION, APPROVAL] }));
    const api = await boot(recorder.fetch);
    const value = (await api.list()).body;
    expect(value.items.map((item) => `${item.kind}:${item.id}`)).toEqual([
      "question:call-1",
      "approval:approval:a-1",
    ]);
    expect(recorder.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "GET " + BASE + "/items",
    ]);
  });

  test("四个写面：answer / ignore / close / read 的路径、方法与请求体，itemId 做 URL 编码", async () => {
    const recorder = recorderOf(() => jsonResponse(QUESTION));
    const api = await boot(recorder.fetch);
    await api.answer({ itemId: "call 1", body: { answers: [{ id: "q1", selected: ["先别发"] }] } });
    await api.ignore({ itemId: "call-1" });
    await api.close({ itemId: "call-1" });
    await api.read({ itemId: "call-1" });
    expect(recorder.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "POST " + BASE + "/items/call%201/answer",
      "POST " + BASE + "/items/call-1/ignore",
      "POST " + BASE + "/items/call-1/close",
      "POST " + BASE + "/items/call-1/read",
    ]);
    expect(JSON.parse(recorder.calls[0]?.body ?? "null")).toEqual({
      answers: [{ id: "q1", selected: ["先别发"] }],
    });
  });

  test("decide：POST /items/{itemId}/decide（体只有 decision），空体 204", async () => {
    const recorder = recorderOf(() => new Response(null, { status: 204 }));
    const api = await boot(recorder.fetch);
    const result = await api.decide({
      itemId: "approval:a 1",
      body: { decision: "allowed-once" },
    });
    expect(result.body).toBeUndefined();
    expect(recorder.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "POST " + BASE + "/items/approval%3Aa%201/decide",
    ]);
    expect(JSON.parse(recorder.calls[0]?.body ?? "null")).toEqual({ decision: "allowed-once" });
  });

  test("非 2xx：抛 ResponseError（状态码、统一错误体与文案都在）", async () => {
    const recorder = recorderOf(() =>
      jsonResponse(
        {
          code: 404,
          msg: "通知不存在：no-such-item",
          errors: [{ code: "NOTIFICATION_NOT_FOUND", message: "通知不存在：no-such-item" }],
        },
        404,
      ),
    );
    const api = await boot(recorder.fetch);
    const error: unknown = await api.read({ itemId: "no-such-item" }).then(
      () => undefined,
      (cause: unknown) => cause,
    );
    expect(error).toBeInstanceOf(ResponseError);
    if (!(error instanceof ResponseError)) throw new Error("期望 ResponseError");
    expect(error.status).toBe(404);
    expect(error.message).toContain("通知不存在");
    expect(error.errors[0]?.code).toBe("NOTIFICATION_NOT_FOUND");
  });
});
