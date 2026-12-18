// 浏览器侧的调用面：`SessionModeStore` → `SessionModeApi` → `apiClient`（假 fetch 注入）。
//
// 判据是「UI 看到的读写面不变」：URL 打到 `/api/session-mode/v1`、缓存与失效语义照旧、非 2xx 抛
// `ResponseError`（文案取自统一错误体）。
import { bootstrapApplication, configure, type App } from "@morlay/zephyr";
import { ResponseError } from "@morlay/zephyr-app/api";
import { ClientConnectionDefault, provideClientConnection } from "@morlay/zephyr-app/ui";
import type { ModeConfig, SessionModeActiveState } from "@morlay/session-mode/contract";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import { SessionModeApi } from "../session-mode.api.ts";
import { SessionModeStore } from "../session-mode.store.ts";

const HOST = "http://127.0.0.1:7331";
const BASE = HOST + "/api/session-mode/v1";

const CONFIG: ModeConfig = {
  presetsOnly: [],
  name: "编码模式",
  description: "编码",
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
};

/** 一份生效态（响应体的形状）。 */
function activeOf(modeId: string): SessionModeActiveState {
  return {
    mode: { id: modeId, name: "编码模式", description: "" },
    config: CONFIG,
    overriddenFields: [],
    catalog: { tools: [], skills: [], policies: [] },
    editable: true,
    deletable: true,
  };
}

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

/**
 * 起一份浏览器半的最小装配：真 `ClientConnection`（给了 origin）+ `SessionModeApi` + `SessionModeStore`。
 * @param fetch - 注入的假 fetch（`SessionModeApi#fetch`，第一次调用前替换）。
 * @returns 应用与 store。
 */
async function boot(fetch: typeof globalThis.fetch): Promise<{
  readonly app: App;
  readonly store: SessionModeStore;
}> {
  const app = await bootstrapApplication({
    providers: [
      ...provideClientConnection(configure(ClientConnectionDefault, { origin: HOST })),
      SessionModeApi,
      SessionModeStore,
    ],
    timeoutMs: 10_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  app.get(SessionModeApi).fetch = fetch;
  return { app, store: app.get(SessionModeStore) };
}

describe("SessionModeStore 走 SessionModeApi（REST）", () => {
  test("loadRoster：GET /modes，只拉一次（缓存）", async () => {
    const roster = { default: "coding", modes: [{ id: "coding", name: "编码模式" }] };
    const recorder = recorderOf(() => jsonResponse(roster));
    const { store } = await boot(recorder.fetch);
    expect(await store.loadRoster()).toEqual(roster);
    expect(await store.loadRoster()).toEqual(roster);
    expect(recorder.calls).toHaveLength(1);
    expect(recorder.calls[0]?.url).toBe(BASE + "/modes");
    expect(recorder.calls[0]?.method).toBe("GET");
  });

  test("loadActive：GET /sessions/{id}/mode，路径参数做 URL 编码", async () => {
    const recorder = recorderOf(() => jsonResponse(activeOf("coding")));
    const { store } = await boot(recorder.fetch);
    const state = await store.loadActive("s 1");
    expect(state.mode.id).toBe("coding");
    expect(recorder.calls[0]?.url).toBe(BASE + "/sessions/s%201/mode");
  });

  test("select：PUT 体是 { mode }，成功清掉这个会话的生效态缓存", async () => {
    const recorder = recorderOf((call) => {
      if (call.method === "PUT") return jsonResponse({ mode: "chat" });
      return jsonResponse(activeOf("coding"));
    });
    const { store } = await boot(recorder.fetch);
    await store.loadActive("s1");
    expect(await store.select("s1", "chat")).toBe("chat");
    const put = recorder.calls[1];
    expect(put?.url).toBe(BASE + "/sessions/s1/mode");
    expect(put?.method).toBe("PUT");
    expect(JSON.parse(put?.body ?? "null")).toEqual({ mode: "chat" });
    // 缓存被清：下一次读生效态重新发 GET。
    await store.loadActive("s1");
    expect(recorder.calls.filter((call) => call.method === "GET")).toHaveLength(2);
  });

  test("非 2xx：抛 ResponseError（状态码、统一错误体与文案都在）", async () => {
    const recorder = recorderOf(() =>
      jsonResponse(
        {
          code: 409,
          msg: "这个会话已经开始，模式不能再改；要换模式请新开一个会话。",
          errors: [{ code: "SESSION_MODE_NOT_EDITABLE", message: "这个会话已经开始" }],
        },
        409,
      ),
    );
    const { store } = await boot(recorder.fetch);
    const error: unknown = await store.select("s1", "chat").then(
      () => undefined,
      (cause: unknown) => cause,
    );
    expect(error).toBeInstanceOf(ResponseError);
    if (!(error instanceof ResponseError)) throw new Error("期望 ResponseError");
    expect(error.status).toBe(409);
    expect(error.message).toContain("这个会话已经开始");
    expect(error.errors[0]?.code).toBe("SESSION_MODE_NOT_EDITABLE");
  });

  test("写面：patch / applyConfig / saveConfig 走对应的 PATCH 与 PUT（体是整份配置）", async () => {
    const recorder = recorderOf(() => jsonResponse(activeOf("coding")));
    const { store } = await boot(recorder.fetch);
    await store.patch("s1", { instructions: null });
    await store.applyConfig("s1", CONFIG);
    await store.saveConfig("s1", CONFIG);
    expect(recorder.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "PATCH " + BASE + "/sessions/s1/mode/overrides",
      "PUT " + BASE + "/sessions/s1/mode/overrides",
      "PUT " + BASE + "/sessions/s1/mode/defaults",
    ]);
    expect(JSON.parse(recorder.calls[0]?.body ?? "null")).toEqual({ instructions: null });
    expect(JSON.parse(recorder.calls[1]?.body ?? "null")).toEqual(CONFIG);
  });

  test("saveAs：POST /modes（体是会话 + 身份），成功后清单作废", async () => {
    const recorder = recorderOf((call) => {
      if (call.method === "POST") return jsonResponse({ id: "custom-b" }, 201);
      return jsonResponse({ default: "coding", modes: [] });
    });
    const { store } = await boot(recorder.fetch);
    await store.loadRoster();
    expect(await store.saveAs("s1", "custom-b", "自定义 B")).toBe("custom-b");
    expect(recorder.calls[1]?.url).toBe(BASE + "/modes");
    expect(JSON.parse(recorder.calls[1]?.body ?? "null")).toEqual({
      sessionId: "s1",
      code: "custom-b",
      name: "自定义 B",
    });
    await store.loadRoster();
    expect(recorder.calls.filter((call) => call.method === "GET")).toHaveLength(2);
  });

  test("remove：DELETE /modes/{modeId}?sessionId=…（modeId 取生效态缓存），成功后清单与生效态都作废", async () => {
    const recorder = recorderOf((call) => {
      if (call.method === "DELETE") return jsonResponse({ mode: "coding" });
      return jsonResponse(activeOf("custom-a"));
    });
    const { store } = await boot(recorder.fetch);
    await store.loadRoster();
    await store.loadActive("s1");
    expect(await store.remove("s1")).toBe("coding");
    const removed = recorder.calls.find((call) => call.method === "DELETE");
    expect(removed?.url).toBe(BASE + "/modes/custom-a?sessionId=s1");
    // 删完清单作废：下一次 loadRoster 重新拉。
    await store.loadRoster();
    expect(
      recorder.calls.filter((call) => call.method === "GET" && call.url.endsWith("/modes")),
    ).toHaveLength(2);
  });
});
