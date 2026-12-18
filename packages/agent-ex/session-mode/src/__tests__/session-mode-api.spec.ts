// session-mode 的 REST 面（真实 HTTP）：`/api/session-mode/v1` 下十条路由的状态码与响应形状、
// 404 / 409 的错误映射，以及 `openapi.json`（`paths` 带 `/api/session-mode/v1` 前缀）。
//
// 装配是整套真的：`provideWeb` + `provideConnection` + `provideApiGroups` + `provideSessionMode()`
// （`sessionModeTestProviders()` 里就有后面两条），会话用真的 agent 建——不替身任何一行。
import { bootstrapApplication, type App } from "@morlay/zephyr";
import { SessionId } from "@morlay/dsh-session/contract";
import {
  configureWebStartup,
  provideConnection,
  provideWeb,
  WebServer,
} from "@morlay/zephyr-app/testing";
import {
  SessionModeActiveStateSchema,
  SessionModeRosterSchema,
} from "@morlay/session-mode/contract";
import type { ModeConfig } from "@morlay/session-mode/contract";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import { z } from "zod";
import { testContextOf, type TestContext } from "./support/context.ts";
import { sessionModeTestProviders } from "./support/session-mode-providers.ts";

// 统一错误体（`{ code, msg, errors[] }`）。
const FailureSchema = z.object({
  code: z.number(),
  msg: z.string(),
  errors: z.array(
    z.object({ code: z.string(), message: z.string(), description: z.string().optional() }),
  ),
});

const BASE = "/api/session-mode/v1";

/** 一份装配（一份 HTTP 宿主 + 真会话行）。 */
interface Host {
  readonly app: App;
  readonly ctx: TestContext;
  readonly origin: string;
}

/**
 * 起一份装配：web（端口 0）+ connection + 本包的整装入口。
 * @returns 应用、根 ctx 与 HTTP 基址。
 */
async function boot(): Promise<Host> {
  const app = await bootstrapApplication({
    providers: [
      ...provideWeb(configureWebStartup({ port: 0 })),
      ...provideConnection(),
      ...sessionModeTestProviders({
        systemPrompt: { includeHarnessIdentity: false, personaPrefix: "部署级提示词。" },
      }),
    ],
    timeoutMs: 30_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return {
    app,
    ctx: testContextOf(app.ctx),
    origin: "http://127.0.0.1:" + String(app.get(WebServer).port),
  };
}

/**
 * 建一个真会话（顺带它的 agent：写面要 agent 在场）。
 * @param ctx - 根 ctx。
 * @param id - 会话 id。
 * @returns 同一个 id 字符串。
 */
async function sessionOf(ctx: TestContext, id: string): Promise<string> {
  const created = await ctx.agents.create({ sessionId: SessionId(id) });
  created.agent.session.append("turn/start", { turn: 0 });
  return id;
}

/**
 * 一个空白（可切模式）的会话：`turn/start` 那条不落，`editable` 保持 true。
 * @param ctx - 根 ctx。
 * @param id - 会话 id。
 * @returns 同一个 id 字符串。
 */
async function blankSessionOf(ctx: TestContext, id: string): Promise<string> {
  await ctx.agents.create({ sessionId: SessionId(id) });
  return id;
}

/** 发一次请求。 */
function call(host: Host, path: string, init?: RequestInit): Promise<Response> {
  return fetch(host.origin + BASE + path, init);
}

/** 带 JSON 请求体的写调用。 */
function write(host: Host, path: string, method: string, body: unknown): Promise<Response> {
  return call(host, path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** 一个失败响应：状态码 + 统一错误体。 */
async function failureOf(response: Response): Promise<z.output<typeof FailureSchema>> {
  return FailureSchema.parse(await response.json());
}

describe("session-mode 的 REST 面", { timeout: 60_000 }, () => {
  test("GET /modes：模式清单（默认模式 + 清单）", async () => {
    const host = await boot();
    const response = await call(host, "/modes");
    expect(response.status).toBe(200);
    const roster = SessionModeRosterSchema.parse(await response.json());
    expect(roster.default).toBe("coding");
    expect(roster.modes.map((row) => row.id)).toEqual(["coding", "chat", "noop"]);
  });

  test("GET /catalog：工具与技能候选两份名单", async () => {
    const host = await boot();
    const response = await call(host, "/catalog");
    expect(response.status).toBe(200);
    const catalog = z
      .object({ tools: z.array(z.string()), skills: z.array(z.string()) })
      .parse(await response.json());
    expect(Array.isArray(catalog.tools)).toBe(true);
    expect(Array.isArray(catalog.skills)).toBe(true);
  });

  test("会话生效态：GET 200、PATCH 字段覆盖、PUT 整份覆盖、404 会话不在场", async () => {
    const host = await boot();
    const id = await blankSessionOf(host.ctx, "api-active");

    const active = await call(host, `/sessions/${id}/mode`);
    expect(active.status).toBe(200);
    const state = SessionModeActiveStateSchema.parse(await active.json());
    expect(state.mode.id).toBe("coding");
    expect(state.overriddenFields).toEqual([]);
    expect(state.editable).toBe(true);

    // 字段级覆盖：`instructions: false`，再 `null` 清回去。
    const patched = await write(host, `/sessions/${id}/mode/overrides`, "PATCH", {
      instructions: false,
    });
    expect(patched.status).toBe(200);
    const afterPatch = SessionModeActiveStateSchema.parse(await patched.json());
    expect(afterPatch.config.instructions).toBe(false);
    expect(afterPatch.overriddenFields).toEqual(["instructions"]);
    const cleared = await write(host, `/sessions/${id}/mode/overrides`, "PATCH", {
      instructions: null,
    });
    expect(cleared.status).toBe(200);
    expect(SessionModeActiveStateSchema.parse(await cleared.json()).overriddenFields).toEqual([]);

    // 整份覆盖：请求体就是一份 `ModeConfig`。
    const next: ModeConfig = { ...state.config, instructions: false };
    const applied = await write(host, `/sessions/${id}/mode/overrides`, "PUT", next);
    expect(applied.status).toBe(200);
    const afterApply = SessionModeActiveStateSchema.parse(await applied.json());
    expect(afterApply.config.instructions).toBe(false);

    // 会话不在场 → 404。
    const missing = await call(host, "/sessions/no-such-session/mode");
    expect(missing.status).toBe(404);
    expect(await failureOf(missing)).toMatchObject({
      code: 404,
      msg: "会话不存在：no-such-session",
      errors: [{ code: "SESSION_NOT_FOUND" }],
    });
  });

  test("切换：PUT /sessions/{id}/mode 200 { mode }、未知模式 404、开过 turn 409", async () => {
    const host = await boot();
    const blank = await blankSessionOf(host.ctx, "api-select");
    const selected = await write(host, `/sessions/${blank}/mode`, "PUT", { mode: "chat" });
    expect(selected.status).toBe(200);
    expect(await selected.json()).toEqual({ mode: "chat" });

    const unknown = await write(host, `/sessions/${blank}/mode`, "PUT", { mode: "no-such-mode" });
    expect(unknown.status).toBe(404);
    expect(await failureOf(unknown)).toMatchObject({
      code: 404,
      errors: [{ code: "MODE_NOT_FOUND" }],
    });

    const started = await sessionOf(host.ctx, "api-started");
    const locked = await write(host, `/sessions/${started}/mode`, "PUT", { mode: "chat" });
    expect(locked.status).toBe(409);
    expect(await failureOf(locked)).toMatchObject({
      code: 409,
      errors: [{ code: "SESSION_MODE_NOT_EDITABLE" }],
    });
  });

  test("另存 / 删除：POST /modes 201 + Location，DELETE 200 回落模式；不可删 409", async () => {
    const host = await boot();
    const id = await blankSessionOf(host.ctx, "api-saved");

    const created = await write(host, "/modes", "POST", {
      sessionId: id,
      code: "custom-a",
      name: "自定义 A",
    });
    expect(created.status).toBe(201);
    expect(created.headers.get("location")).toBe(BASE + "/modes/custom-a");
    expect(await created.json()).toEqual({ id: "custom-a" });
    const roster = SessionModeRosterSchema.parse(await (await call(host, "/modes")).json());
    expect(roster.modes.map((row) => row.id)).toContain("custom-a");

    // 同名的再来一次 → 409。
    const duplicate = await write(host, "/modes", "POST", { sessionId: id, code: "custom-a" });
    expect(duplicate.status).toBe(409);
    expect(await failureOf(duplicate)).toMatchObject({ code: 409, errors: [{ code: "CONFLICT" }] });

    // 不合法 code → 400。
    const invalid = await write(host, "/modes", "POST", { sessionId: id, code: "bad code!" });
    expect(invalid.status).toBe(400);
    expect(await failureOf(invalid)).toMatchObject({
      code: 400,
      errors: [{ code: "BAD_REQUEST" }],
    });

    // 切到新模式再删它：会话回落到部署默认 `coding`。
    expect((await write(host, `/sessions/${id}/mode`, "PUT", { mode: "custom-a" })).status).toBe(
      200,
    );
    const removed = await call(host, `/modes/custom-a?sessionId=${id}`, { method: "DELETE" });
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ mode: "coding" });

    // 部署默认模式不能删 → 409；不存在的模式 → 404；会话不在场 → 404。
    const notDeletable = await call(host, `/modes/coding?sessionId=${id}`, { method: "DELETE" });
    expect(notDeletable.status).toBe(409);
    expect(await failureOf(notDeletable)).toMatchObject({
      code: 409,
      errors: [{ code: "MODE_NOT_DELETABLE" }],
    });
    const unknown = await call(host, `/modes/no-such-mode?sessionId=${id}`, { method: "DELETE" });
    expect(unknown.status).toBe(404);
    expect(await failureOf(unknown)).toMatchObject({
      code: 404,
      errors: [{ code: "MODE_NOT_FOUND" }],
    });
    const noSession = await call(host, "/modes/coding?sessionId=no-such-session", {
      method: "DELETE",
    });
    expect(noSession.status).toBe(404);
    expect(await failureOf(noSession)).toMatchObject({
      code: 404,
      errors: [{ code: "SESSION_NOT_FOUND" }],
    });
  });

  test("写默认：PUT .../defaults 与 POST .../defaults 都 200 生效态", async () => {
    const host = await boot();
    const id = await blankSessionOf(host.ctx, "api-defaults");
    const active = SessionModeActiveStateSchema.parse(
      await (await call(host, `/sessions/${id}/mode`)).json(),
    );
    const saved = await write(host, `/sessions/${id}/mode/defaults`, "PUT", {
      ...active.config,
      description: "写回默认的描述",
    });
    expect(saved.status).toBe(200);
    expect(SessionModeActiveStateSchema.parse(await saved.json()).config.description).toBe(
      "写回默认的描述",
    );
    const promoted = await call(host, `/sessions/${id}/mode/defaults`, { method: "POST" });
    expect(promoted.status).toBe(200);
    expect(SessionModeActiveStateSchema.parse(await promoted.json()).mode.id).toBe("coding");
  });

  test("openapi.json：paths 带 /api/session-mode/v1 前缀，六条路径齐", async () => {
    const host = await boot();
    const response = await fetch(host.origin + BASE + "/openapi.json");
    expect(response.status).toBe(200);
    const document = z
      .object({ openapi: z.string().startsWith("3.1"), paths: z.record(z.string(), z.unknown()) })
      .parse(await response.json());
    expect(Object.keys(document.paths).sort()).toEqual([
      BASE + "/catalog",
      BASE + "/modes",
      BASE + "/modes/{modeId}",
      BASE + "/sessions/{sessionId}/mode",
      BASE + "/sessions/{sessionId}/mode/defaults",
      BASE + "/sessions/{sessionId}/mode/overrides",
    ]);
  });
});
