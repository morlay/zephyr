// better-session 的 REST 契约与实现（**真实 HTTP**）：载体经 `/api` 前缀的那条链路分派。
//
// 装配是生产同形的最小份：`provideWeb` + `provideConnection` + `provideApiGroups` + 会话存储 + 本包的服务面。
// 判据三组：16 条路由的状态码与响应形状；作业 202 + 轮询 + 取消与批量 `items`；错误映射 400 / 404 / 409 / 422；
// 以及 `GET /api/better-session/v1/openapi.json` 的 `paths` 带前缀。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootstrapApplication, without, type App } from "@morlay/zephyr";
import { AppEnv } from "@morlay/zephyr-app/contract";
import {
  configureWebStartup,
  createTestingAppEnv,
  provideApiGroups,
  provideConnection,
  provideWeb,
  WebServer,
} from "@morlay/zephyr-app/testing";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { meta, oneTurnLogStepFirst, twoTurnLog } from "@morlay/dsh-session/testing";
import { StorageTakeoverDefault } from "@morlay/session-rdb";
import { provideBetterSessionServer } from "@morlay/session-rdb/server";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { strToU8 } from "fflate";
import { onTestFinished } from "vitest";
import { openInitializedSqlite } from "../../__tests__/support/sqlite.ts";
import { zipOf } from "../../__tests__/support/zip.ts";

const BASE = "/api/better-session/v1";

interface Http {
  readonly app: App;
  readonly origin: string;
  readonly root: string;
}

// 与线上同形的装配：web server + connection（`/api` 前缀）+ api-group 载体 + 本包服务面。
async function bootHttp(): Promise<Http> {
  const root = await mkdtemp(join(tmpdir(), "better-session-http-"));
  const appEnv = createTestingAppEnv({ root });
  const app = await bootstrapApplication({
    providers: [
      { provide: AppEnv, useValue: appEnv },
      ...provideSession(),
      ...provideSessionProjection(),
      ...provideWeb(configureWebStartup({ port: 0 })),
      ...provideConnection(),
      ...provideApiGroups(),
      ...provideBetterSessionServer(without(StorageTakeoverDefault)),
    ],
    timeoutMs: 30_000,
  });
  onTestFinished(async () => {
    await app.dispose().catch(() => undefined);
    await rm(root, { recursive: true, force: true });
  });
  return { app, origin: "http://127.0.0.1:" + String(app.get(WebServer).port), root };
}

async function seed(http: Http, id: string, log = twoTurnLog()): Promise<void> {
  const handle = await http.app.get(SessionPersistence).create(meta(id, "/work"));
  await handle.append(log);
  await handle.close();
}

// 直接改库造前置状态（归档标记 / 坏事件行）：与生产同一条 SQLite 文件。
async function mutateSqlite(http: Http, sql: string): Promise<void> {
  const sqlite = await openInitializedSqlite(join(http.root, "sessions", "sessions.sqlite"), "wal");
  try {
    sqlite.exec(sql);
  } finally {
    sqlite.close();
  }
}

function post(http: Http, path: string, body: unknown): Promise<Response> {
  return fetch(http.origin + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// 错误链里的一条（缺必需两格就不算）。
function isFailureDescriptor(
  value: unknown,
): value is { readonly code: string; readonly pointer?: string } {
  return isRecord(value) && typeof value["code"] === "string";
}

// 记到的一条记录（数组不算：这些响应体都是对象）。
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// 响应体按调用点声明的 `T` 读（与 `valueOfWire` 同一条口径：运行期只判「解出来了」）。
async function bodyOf<T>(response: Response): Promise<T> {
  const parsed: unknown = await response.json();
  if (!isValueOf<T>(parsed)) throw new TypeError("[better-session spec] 响应体解析不出值");
  return parsed;
}

function isValueOf<T>(value: unknown): value is T {
  return value !== undefined;
}

// 统一错误体（`{ code, msg, errors[] }`）：失败码取错误链第一条。
async function failureOf(response: Response): Promise<{
  readonly status: number;
  readonly code: string | undefined;
  readonly msg: string;
  readonly errors: readonly { readonly code: string; readonly pointer?: string }[];
}> {
  const record = await bodyOf<Readonly<Record<string, unknown>>>(response);
  const rawErrors = record["errors"];
  const errors = Array.isArray(rawErrors) ? rawErrors.filter(isFailureDescriptor) : [];
  return {
    status: response.status,
    code: errors[0]?.code,
    msg: typeof record["msg"] === "string" ? record["msg"] : "",
    errors,
  };
}

describe("better-session 的 REST 面（真实 HTTP）", { timeout: 60_000 }, () => {
  test("16 条路由的状态码与响应形状；作业 202 + 轮询 + 取消；批量 items；错误映射", async () => {
    const http = await bootHttp();
    const { origin } = http;
    await seed(http, "api-1");
    await seed(http, "api-del", oneTurnLogStepFirst());
    await seed(http, "api-bulk", oneTurnLogStepFirst());
    await seed(http, "api-repair");
    await mutateSqlite(
      http,
      "UPDATE t_sessions SET f_archived_at = 1 WHERE f_session_id IN ('api-del', 'api-bulk')",
    );
    await mutateSqlite(
      http,
      "UPDATE t_events SET f_data = '{' WHERE f_event_id = " +
        "(SELECT f_event_id FROM t_session_events WHERE f_session_id = 'api-repair' AND f_sequence = 4)",
    );

    // ① GET /sessions
    // 默认不返回已归档（`api-bulk` / `api-del`）；显式 `archived=all` 才全量。
    const rows = await fetch(origin + BASE + "/sessions?page=1&pageSize=10");
    expect(rows.status).toBe(200);
    const rowsBody = await bodyOf<{ items: { sessionId: string }[]; total: number }>(rows);
    expect(rowsBody.total).toBe(2);
    expect(rowsBody.items.map((item) => item.sessionId).sort()).toEqual(["api-1", "api-repair"]);
    const allRows = await fetch(origin + BASE + "/sessions?page=1&pageSize=10&archived=all");
    expect(allRows.status).toBe(200);
    const allBody = await bodyOf<{ items: { sessionId: string }[]; total: number }>(allRows);
    expect(allBody.total).toBe(4);
    expect(allBody.items.map((item) => item.sessionId).sort()).toEqual([
      "api-1",
      "api-bulk",
      "api-del",
      "api-repair",
    ]);

    // ② GET /sessions/{id}/export
    const exported = await fetch(origin + BASE + "/sessions/api-1/export");
    expect(exported.status).toBe(200);
    const exportBody = await bodyOf<{ filename: string; zip: string }>(exported);
    expect(exportBody.filename).toBe("api-1.zip");
    expect(exportBody.zip.length).toBeGreaterThan(0);

    // ③ GET /sessions/{id}/events
    const events = await fetch(origin + BASE + "/sessions/api-1/events?limit=5");
    expect(events.status).toBe(200);
    const eventsBody = await bodyOf<{ total: number; window: { fromSeq: number } }>(events);
    expect(eventsBody.total).toBeGreaterThan(0);
    expect(eventsBody.window.fromSeq).toBe(0);

    // ④ POST /session-imports → 201 + Location
    const imported = await post(http, BASE + "/session-imports", { zip: exportBody.zip });
    expect(imported.status).toBe(201);
    const importBody = await bodyOf<{ sessionId: string }>(imported);
    expect(imported.headers.get("location")).toBe(BASE + "/sessions/" + importBody.sessionId);

    // ⑤ POST /session-imports/batch → 200 + 逐条 items（坏包带域码）
    const badZip = await zipOf({ "notes.txt": strToU8("not a session") });
    const bad = Buffer.from(badZip).toString("base64");
    const batch = await post(http, BASE + "/session-imports/batch", {
      zips: [exportBody.zip, bad],
    });
    expect(batch.status).toBe(200);
    const batchBody = await bodyOf<{ items: { ok: boolean; code?: string }[] }>(batch);
    expect(batchBody.items[0]?.ok).toBe(true);
    expect(batchBody.items[1]).toMatchObject({ ok: false, code: "SESSION_IMPORT_NO_ARTIFACT" });

    // ⑥ POST /session-exports → 200 + 逐条 items
    const exports = await post(http, BASE + "/session-exports", {
      sessionIds: ["api-1", "absent"],
    });
    expect(exports.status).toBe(200);
    const exportsBody = await bodyOf<{
      items: { sessionId: string; ok: boolean; code?: string }[];
    }>(exports);
    expect(exportsBody.items[0]).toMatchObject({ sessionId: "api-1", ok: true });
    expect(exportsBody.items[1]).toMatchObject({ ok: false, code: "SESSION_NOT_FOUND" });

    // ⑦ POST /sessions/{id}/rewind → 200（截断返回配平后的 keptLength）
    const rewound = await post(http, BASE + "/sessions/api-1/rewind", { atSeq: 6 });
    expect(rewound.status).toBe(200);
    expect((await bodyOf<{ keptLength: number }>(rewound)).keptLength).toBe(6);

    // ⑧ POST /sessions/{id}/repairs → 200（坏尾部被丢掉）
    const repaired = await post(http, BASE + "/sessions/api-repair/repairs", {
      action: "drop-tail",
    });
    expect(repaired.status).toBe(200);
    expect((await bodyOf<{ keptEvents: number }>(repaired)).keptEvents).toBe(4);

    // ⑨ DELETE /sessions?sessionIds=… → 200 + 逐条 items
    const bulk = await fetch(origin + BASE + "/sessions?sessionIds=api-bulk&sessionIds=api-1", {
      method: "DELETE",
    });
    expect(bulk.status).toBe(200);
    const bulkBody = await bodyOf<{ items: { sessionId: string; ok: boolean }[] }>(bulk);
    expect(bulkBody.items).toEqual([
      { sessionId: "api-bulk", ok: true },
      { sessionId: "api-1", ok: false, code: "SESSION_NOT_ARCHIVED" },
    ]);

    // ⑩ DELETE /sessions/{id} → 200（归档过的删得掉）
    const deleted = await fetch(origin + BASE + "/sessions/api-del", { method: "DELETE" });
    expect(deleted.status).toBe(200);
    expect(await bodyOf<{ deleted: string }>(deleted)).toEqual({ deleted: "api-del" });

    // ⑪ POST /maintenance-jobs → 202 + Location；轮询 GET /maintenance-jobs/{jobId}
    const submitted = await post(http, BASE + "/maintenance-jobs", { kind: "organize" });
    expect(submitted.status).toBe(202);
    const job = await bodyOf<{ jobId: string }>(submitted);
    expect(submitted.headers.get("location")).toBe(BASE + "/maintenance-jobs/" + job.jobId);
    let stage = "";
    for (let attempt = 0; attempt < 600; attempt += 1) {
      const response = await fetch(origin + BASE + "/maintenance-jobs/" + job.jobId);
      expect(response.status).toBe(200);
      const status = await bodyOf<{ stage: string; done: boolean }>(response);
      stage = status.stage;
      if (status.done) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(stage).toBe("done");

    // ⑫ POST /jobs/{jobId}/cancel → 200
    const cancelled = await post(http, BASE + "/jobs/" + job.jobId + "/cancel", {});
    expect(cancelled.status).toBe(200);
    expect((await bodyOf<{ cancelled: boolean }>(cancelled)).cancelled).toBe(true);

    // ⑬ GET /library → 200
    const library = await fetch(origin + BASE + "/library");
    expect(library.status).toBe(200);
    expect(await bodyOf<Record<string, unknown>>(library)).toMatchObject({
      vacuumRecommended: expect.any(Boolean),
    });

    // ⑭ GET /consistency → 200
    const consistency = await fetch(origin + BASE + "/consistency");
    expect(consistency.status).toBe(200);
    expect(await bodyOf<Record<string, unknown>>(consistency)).toMatchObject({
      ok: expect.any(Boolean),
    });

    // ⑮ GET /usage?range=all → 200
    const usage = await fetch(origin + BASE + "/usage?range=all");
    expect(usage.status).toBe(200);
    expect(await bodyOf<Record<string, unknown>>(usage)).toMatchObject({
      totals: { totalTokens: 0 },
    });
  });

  test("错误映射：400 / 404 / 409 / 422 各按语义给，域码留在统一错误体的第一个 error 上", async () => {
    const http = await bootHttp();
    const { origin } = http;
    await seed(http, "mapping-1", oneTurnLogStepFirst());

    // 400：query 严格解析（布尔只收 true / false）
    const badQuery = await failureOf(
      await fetch(origin + BASE + "/sessions?includeSubagents=TRUE"),
    );
    expect(badQuery.status).toBe(400);
    expect(badQuery.code).toBe("VALIDATION_FAILED");
    expect(badQuery.errors[1]).toMatchObject({
      code: "INVALID_PARAMETER",
      pointer: "/includeSubagents",
    });

    // 404：会话不存在（删除 / 导出）与不认识的作业
    const missingDelete = await failureOf(
      await fetch(origin + BASE + "/sessions/absent", { method: "DELETE" }),
    );
    expect(missingDelete.status).toBe(404);
    expect(missingDelete.code).toBe("SESSION_NOT_FOUND");
    const missingExport = await failureOf(await fetch(origin + BASE + "/sessions/absent/export"));
    expect(missingExport.status).toBe(404);
    const missingJob = await failureOf(await fetch(origin + BASE + "/maintenance-jobs/nope"));
    expect(missingJob.status).toBe(404);

    // 409：未归档的会话不让删
    const notArchived = await failureOf(
      await fetch(origin + BASE + "/sessions/mapping-1", { method: "DELETE" }),
    );
    expect(notArchived.status).toBe(409);
    expect(notArchived.code).toBe("SESSION_NOT_ARCHIVED");

    // 422：坏包（合法的 zip 但没有会话 artifact）——整条导入失败，码指名道姓
    const badZip = await zipOf({ "notes.txt": strToU8("not a session") });
    const unprocessable = await failureOf(
      await post(http, BASE + "/session-imports", {
        zip: Buffer.from(badZip).toString("base64"),
      }),
    );
    expect(unprocessable.status).toBe(422);
    expect(unprocessable.code).toBe("SESSION_IMPORT_NO_ARTIFACT");

    // 405：路径在、方法不在
    const method = await fetch(origin + BASE + "/sessions/mapping-1", { method: "PATCH" });
    expect(method.status).toBe(405);
    expect(method.headers.get("allow")).toBe("DELETE");
  });

  test("GET /api/better-session/v1/openapi.json：paths 带前缀，16 个操作齐", async () => {
    const http = await bootHttp();
    const response = await fetch(http.origin + BASE + "/openapi.json");
    expect(response.status).toBe(200);
    const document = await bodyOf<{
      openapi: string;
      info: { title: string };
      paths: Record<string, Record<string, unknown>>;
      tags?: { name: string }[];
    }>(response);
    expect(document.openapi.startsWith("3.1")).toBe(true);
    // 每条路径都带 `/api/better-session/v1` 前缀（与业务路由同一准入）。
    expect(Object.keys(document.paths).every((path) => path.startsWith(BASE + "/"))).toBe(true);
    expect(Object.keys(document.paths)).toContain(BASE + "/sessions");
    // 15 条路径、16 个操作（`/sessions` 上 GET 与 DELETE 各一个）。
    expect(Object.keys(document.paths)).toHaveLength(15);
    const operations = Object.values(document.paths).flatMap((item) =>
      Object.keys(item).filter((key) => key !== "parameters"),
    );
    expect(operations).toHaveLength(16);
    // 状态码与成功响应：导入 201、维护作业 202 都声明在 responses 里。
    expect(document.paths[BASE + "/session-imports"]?.["post"]).toMatchObject({
      responses: { "201": expect.any(Object) },
    });
    expect(document.paths[BASE + "/maintenance-jobs"]?.["post"]).toMatchObject({
      responses: { "202": expect.any(Object) },
    });
  });
});
