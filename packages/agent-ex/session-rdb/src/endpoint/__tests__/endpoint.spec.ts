// REST 端点的行为：十六条路由经载体（`ApiRouter`）调得通，请求/响应形状与契约一致。
//
// 判据是 wire 面（路径 / 方法 / 状态码 / 响应体），不直测内部方法。
import { join } from "node:path";
import { sessionFormatLogFilename } from "@morlay/dsh-session";
import { SESSION_FORMAT_VERSION, SessionId } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { strToU8 } from "fflate";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { API_BASE, apiCall, apiRouterOf, failureOf, jsonOf } from "../../__tests__/support/api.ts";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";
import { openInitializedSqlite } from "../../__tests__/support/sqlite.ts";
import { zipOf } from "../../__tests__/support/zip.ts";
import { meta, oneTurnLogStepFirst, turnLog, twoTurnLog } from "@morlay/dsh-session/testing";

// 轮询一次维护作业直到收口（异步作业：提交回 jobId，报告随状态交回）。
async function untilDone(
  harness: Harness,
  jobId: string,
): Promise<{
  stage: string;
  done: boolean;
  error?: { code: string; message: string };
  report?: { vacuumed: boolean; stoppedAgents: number; rebuiltSessions: number };
}> {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    const response = await apiCall(harness.app, {
      method: "GET",
      path: API_BASE + "/maintenance-jobs/" + jobId,
    });
    const status = await jsonOf<{
      stage: string;
      done: boolean;
      error?: { code: string; message: string };
      report?: { vacuumed: boolean; stoppedAgents: number; rebuiltSessions: number };
    }>(response);
    if (status.done) return status;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("整理作业没有在预期时间内收口：" + jobId);
}

async function start(): Promise<Harness> {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return harness;
}

async function seed(harness: Harness, id: string, log = twoTurnLog()): Promise<void> {
  const handle = await harness.app.get(SessionPersistence).create(meta(id, "/work"));
  await handle.append(log);
  await handle.close();
}

// 把某个 seq 的事件行写坏：已提交区里的坏行不会被当作撕裂尾部丢掉，这份会话就读不出来了。
async function corruptEvent(harness: Harness, id: string, seq: number): Promise<void> {
  const sqlite = await openInitializedSqlite(
    join(harness.root, "sessions", "sessions.sqlite"),
    "wal",
  );
  try {
    sqlite
      .prepare(
        "UPDATE t_events SET f_data = '{' WHERE f_event_id = " +
          "(SELECT f_event_id FROM t_session_events WHERE f_session_id = ? AND f_sequence = ?)",
      )
      .run(id, seq);
  } finally {
    sqlite.close();
  }
}

describe("better-session 的会话资源", () => {
  test("GET /sessions 给出会话行（含标题与归档标记）并按页返回", async () => {
    const harness = await start();
    await seed(harness, "row-1");
    await seed(harness, "row-2", oneTurnLogStepFirst());

    const value = await jsonOf<{
      items: { sessionId: string }[];
      total: number;
      page: number;
      pageSize: number;
    }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions",
        query: { page: 1, pageSize: 10 },
      }),
    );
    expect(value.total).toBe(2);
    expect(value.items.map((item) => item.sessionId).sort()).toEqual(["row-1", "row-2"]);
    expect(value).toMatchObject({ page: 1, pageSize: 10 });
  });

  test("GET /sessions 的搜索在后端做（query 走 query 参数）", async () => {
    const harness = await start();
    await seed(harness, "searchable");

    const none = await jsonOf<{ total: number }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions",
        query: { query: "不存在的标题" },
      }),
    );
    expect(none.total).toBe(0);
  });

  test("GET /usage 回报总量、子代理拆分、按天桶与按会话行（形状与契约一致）", async () => {
    const harness = await start();
    await seed(harness, "usage-1");

    const value = await jsonOf<{
      totals: { turns: number; totalTokens: number };
      subagent: { turns: number };
      human: { turns: number };
      buckets: readonly unknown[];
      sessions: readonly { sessionId: string }[];
    }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/usage",
        query: { range: "all" },
      }),
    );
    // 本次用例的日志没有模型 usage：活动计数按「会话有用量行」的口径过滤，因此全零。
    expect(value.totals).toMatchObject({ turns: 0, totalTokens: 0 });
    expect(value.subagent.turns + value.human.turns).toBe(value.totals.turns);
    expect(Array.isArray(value.buckets)).toBe(true);
    expect(Array.isArray(value.sessions)).toBe(true);
  });

  test("GET /usage 的 range 只影响统计窗口，不影响返回形状", async () => {
    const harness = await start();
    await seed(harness, "usage-range");

    const day = await jsonOf<{ totals: unknown }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/usage",
        query: { range: "day" },
      }),
    );
    const all = await jsonOf<{ totals: unknown }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/usage",
        query: { range: "all" },
      }),
    );

    expect(day.totals).toBeDefined();
    expect(all.totals).toBeDefined();
  });

  test("GET /sessions 的页码越界带 SESSION_ROWS_INVALID_PAGE（400，不是网关兜底码）", async () => {
    const harness = await start();
    await seed(harness, "page-oob");

    const tooDeep = await failureOf(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions",
        query: { page: 1e9 },
      }),
    );
    expect(tooDeep.status).toBe(400);
    expect(tooDeep.code).toBe("SESSION_ROWS_INVALID_PAGE");

    // 分页参数在宿主夹住：非整数与越界值**不**报错，回落到默认那一页。
    const sloppy = await jsonOf<{ page: number; pageSize: number }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions",
        query: { page: 1.5, pageSize: -3 },
      }),
    );
    expect(sloppy.page).toBe(1);
    expect(sloppy.pageSize).toBeGreaterThan(0);
  });

  test("GET /usage 的未知 range 带 SESSION_USAGE_INVALID_RANGE（400，不静默降级成 all）", async () => {
    const harness = await start();
    await seed(harness, "usage-bad-range");

    const bad = await failureOf(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/usage",
        query: { range: "1y" },
      }),
    );
    expect(bad.status).toBe(400);
    expect(bad.code).toBe("SESSION_USAGE_INVALID_RANGE");
  });

  test("GET /sessions/{id}/export 给 base64 的 zip；POST /session-imports 能把它读回来（201 + Location）", async () => {
    const harness = await start();
    await seed(harness, "roundtrip", oneTurnLogStepFirst());

    const exported = await jsonOf<{ filename: string; zip: string }>(
      await apiCall(harness.app, { method: "GET", path: API_BASE + "/sessions/roundtrip/export" }),
    );
    expect(exported.zip.length).toBeGreaterThan(0);

    const response = await apiCall(harness.app, {
      method: "POST",
      path: API_BASE + "/session-imports",
      body: { zip: exported.zip },
    });
    const imported = await jsonOf<{ sessionId: string }>(response, 201);
    expect(response.headers.get("location")).toBe(API_BASE + "/sessions/" + imported.sessionId);
    const reader = await harness.app
      .get(SessionPersistence)
      .open(SessionId(imported.sessionId), "read");
    const events = (await reader.read()).events;
    await reader.close();
    expect(events).toHaveLength(6);
  });

  test("POST /session-exports 逐条给出 zip（每条一份，文件名按会话）与不存在那条的域码", async () => {
    const harness = await start();
    await seed(harness, "batch-a", oneTurnLogStepFirst());
    await seed(harness, "batch-b");

    const value = await jsonOf<{
      items: { sessionId: string; ok: boolean; code?: string; filename?: string; zip?: string }[];
    }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/session-exports",
        body: { sessionIds: ["batch-a", "absent", "batch-b"] },
      }),
    );
    expect(
      value.items.map(({ sessionId, ok, code, filename }) => ({ sessionId, ok, code, filename })),
    ).toEqual([
      { sessionId: "batch-a", ok: true, code: undefined, filename: "batch-a.zip" },
      { sessionId: "absent", ok: false, code: "SESSION_NOT_FOUND", filename: undefined },
      { sessionId: "batch-b", ok: true, code: undefined, filename: "batch-b.zip" },
    ]);
    expect(value.items[0]?.zip?.length).toBeGreaterThan(0);
  });

  test("POST /session-imports/batch 逐条导入：好包建成新会话，坏包带域码（整批不回滚）", async () => {
    const harness = await start();
    await seed(harness, "batch-source", oneTurnLogStepFirst());
    const exported = await jsonOf<{ items: { zip: string }[] }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/session-exports",
        body: { sessionIds: ["batch-source"] },
      }),
    );
    const good = exported.items[0]?.zip ?? "";
    // 一份合法的 zip，但没有上游 format 的 artifact 行。
    const badZip = await zipOf({ "notes.txt": strToU8("not a session") });
    const bad = Buffer.from(badZip).toString("base64");

    const value = await jsonOf<{
      items: { sessionId?: string; ok: boolean; code?: string; filename?: string }[];
    }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/session-imports/batch",
        body: { zips: [good, bad] },
      }),
    );
    expect(value.items[0]).toMatchObject({
      ok: true,
      filename: sessionFormatLogFilename(SESSION_FORMAT_VERSION),
    });
    expect(value.items[1]).toMatchObject({ ok: false, code: "SESSION_IMPORT_NO_ARTIFACT" });
    // 成功的那个读得出来（源会话 6 条事件）。
    const reader = await harness.app
      .get(SessionPersistence)
      .open(SessionId(value.items[0]?.sessionId ?? ""), "read");
    const events = (await reader.read()).events;
    await reader.close();
    expect(events).toHaveLength(6);
  });

  test("DELETE /sessions/{id} 拒绝未归档的会话（409，码带到 wire 上）", async () => {
    const harness = await start();
    await seed(harness, "not-archived");

    const failure = await failureOf(
      await apiCall(harness.app, { method: "DELETE", path: API_BASE + "/sessions/not-archived" }),
    );
    expect(failure.status).toBe(409);
    expect(failure.code).toBe("SESSION_NOT_ARCHIVED");
  });

  test("DELETE /sessions/{id} 拒绝不存在的会话（404）", async () => {
    const harness = await start();

    const failure = await failureOf(
      await apiCall(harness.app, { method: "DELETE", path: API_BASE + "/sessions/absent" }),
    );
    expect(failure.status).toBe(404);
    expect(failure.code).toBe("SESSION_NOT_FOUND");
  });

  test("DELETE /sessions?sessionIds=… 逐条返回结果：可删的删掉，未归档的带 SESSION_NOT_ARCHIVED（整批不回滚）", async () => {
    const harness = await start();
    await seed(harness, "bulk-deletable", oneTurnLogStepFirst());
    await seed(harness, "bulk-kept", oneTurnLogStepFirst());
    const sqlite = await openInitializedSqlite(
      join(harness.root, "sessions", "sessions.sqlite"),
      "wal",
    );
    try {
      sqlite.exec("UPDATE t_sessions SET f_archived_at = 1 WHERE f_session_id = 'bulk-deletable'");
    } finally {
      sqlite.close();
    }

    const value = await jsonOf<{ items: { sessionId: string; ok: boolean; code?: string }[] }>(
      await apiCall(harness.app, {
        method: "DELETE",
        path: API_BASE + "/sessions",
        query: { sessionIds: ["bulk-deletable", "bulk-kept", "absent"] },
      }),
    );
    expect(value.items).toEqual([
      { sessionId: "bulk-deletable", ok: true },
      { sessionId: "bulk-kept", ok: false, code: "SESSION_NOT_ARCHIVED" },
      { sessionId: "absent", ok: false, code: "SESSION_NOT_FOUND" },
    ]);
    // 整批不回滚：已提交的删除保留，失败的会话仍在列表里。
    const rows = await jsonOf<{ items: { sessionId: string }[] }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions",
        query: { page: 1, pageSize: 10 },
      }),
    );
    expect(rows.items.map((item) => item.sessionId)).toEqual(["bulk-kept"]);
  });

  test("GET /sessions 的结构化过滤（归档 / 来源 / 时间）在宿主侧生效", async () => {
    const harness = await start();
    await seed(harness, "filter-archived", oneTurnLogStepFirst());
    await seed(harness, "filter-kept", twoTurnLog());
    const sqlite = await openInitializedSqlite(
      join(harness.root, "sessions", "sessions.sqlite"),
      "wal",
    );
    try {
      sqlite.exec("UPDATE t_sessions SET f_archived_at = 1 WHERE f_session_id = 'filter-archived'");
    } finally {
      sqlite.close();
    }

    const archived = await jsonOf<{ items: { sessionId: string }[] }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions",
        query: { page: 1, pageSize: 10, archived: "only" },
      }),
    );
    expect(archived.items.map((item) => item.sessionId)).toEqual(["filter-archived"]);

    const unarchived = await jsonOf<{ items: { sessionId: string }[] }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions",
        query: { page: 1, pageSize: 10, archived: "unarchived", updatedAfter: 6 },
      }),
    );
    expect(unarchived.items.map((item) => item.sessionId)).toEqual(["filter-kept"]);
  });
});

describe("better-session 的维护作业与库状态", () => {
  test("POST /maintenance-jobs 是异步作业：202 + Location，轮询到 done 才有报告", async () => {
    const harness = await start();
    await seed(harness, "organize-1");

    const response = await apiCall(harness.app, {
      method: "POST",
      path: API_BASE + "/maintenance-jobs",
      body: { kind: "organize" },
    });
    const submitted = await jsonOf<{ jobId: string }>(response, 202);
    expect(typeof submitted.jobId).toBe("string");
    expect(response.headers.get("location")).toBe(
      API_BASE + "/maintenance-jobs/" + submitted.jobId,
    );

    const status = await untilDone(harness, submitted.jobId);
    expect(status.stage).toBe("done");
    expect(status.report?.vacuumed).toBe(true);
    expect(status.report?.stoppedAgents).toBe(0);
    expect(status.report?.rebuiltSessions).toBe(1);
  });

  test("GET /library：未建索引的会话数与待办迁移数报得出来，压缩建议按阈值给", async () => {
    const harness = await start();
    await seed(harness, "library-1");

    const status = await jsonOf<{
      schemaVersion: number;
      expectedSchemaVersion: number;
      pendingMigrations: number;
      unmigratedSessions: number;
      vacuumRecommended: boolean;
      reclaimableBytes?: number;
    }>(await apiCall(harness.app, { method: "GET", path: API_BASE + "/library" }));

    // 迁移都在打开时跑完（清单里没有离线迁移）：待办 0；会话是本次刚建的，回合行已在 → 未建索引 0。
    expect(status.pendingMigrations).toBe(0);
    expect(status.unmigratedSessions).toBe(0);
    expect(status.expectedSchemaVersion).toBe(status.schemaVersion);
    expect(typeof status.vacuumRecommended).toBe("boolean");
  });

  test("kind=vacuum：独立作业，阶段走 checkpoint → vacuum → checkpoint，报告带回收量与耗时", async () => {
    const harness = await start();
    const submitted = await jsonOf<{ jobId: string }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/maintenance-jobs",
        body: { kind: "vacuum" },
      }),
      202,
    );

    const stages = new Set<string>();
    let report:
      | { vacuumed?: boolean; reclaimedBytes?: number; durations?: Record<string, number> }
      | undefined;
    for (let attempt = 0; attempt < 600; attempt += 1) {
      const status = await jsonOf<{
        stage: string;
        done: boolean;
        report?: {
          vacuumed?: boolean;
          reclaimedBytes?: number;
          durations?: Record<string, number>;
        };
      }>(
        await apiCall(harness.app, {
          method: "GET",
          path: API_BASE + "/maintenance-jobs/" + submitted.jobId,
        }),
      );
      stages.add(status.stage);
      if (status.done) {
        report = status.report;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(stages.has("done")).toBe(true);
    expect(report?.vacuumed).toBe(true);
    expect(typeof report?.reclaimedBytes).toBe("number");
    // 三段都跑过：耗时按段落在报告里（小库上 checkpoint / vacuum 可能都是 0 ms，但键必须在）。
    expect(Object.keys(report?.durations ?? {}).sort()).toEqual(["checkpoint", "vacuum"]);
  });

  test("kind=organize 且 vacuum: false 时状态里不出现 vacuum 阶段，报告标未压缩", async () => {
    const harness = await start();
    await seed(harness, "organize-novacuum");

    const submitted = await jsonOf<{ jobId: string }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/maintenance-jobs",
        body: { kind: "organize", vacuum: false },
      }),
      202,
    );
    const stages = new Set<string>();
    let report: { vacuumed?: boolean } | undefined;
    for (let attempt = 0; attempt < 600; attempt += 1) {
      const status = await jsonOf<{
        stage: string;
        done: boolean;
        report?: { vacuumed?: boolean };
      }>(
        await apiCall(harness.app, {
          method: "GET",
          path: API_BASE + "/maintenance-jobs/" + submitted.jobId,
        }),
      );
      stages.add(status.stage);
      if (status.done) {
        report = status.report;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(stages.has("vacuum"), "vacuum: false 不该出现 VACUUM 阶段").toBe(false);
    expect(report?.vacuumed).toBe(false);
  });

  test("GET /maintenance-jobs/{jobId}：不认识的 jobId 给 404（不是 500）", async () => {
    const harness = await start();

    const failure = await failureOf(
      await apiCall(harness.app, { method: "GET", path: API_BASE + "/maintenance-jobs/nope" }),
    );
    expect(failure.status).toBe(404);
  });

  test("POST /jobs/{jobId}/cancel 记下取消（cancelled: true）", async () => {
    const harness = await start();

    const value = await jsonOf<{ cancelled: boolean }>(
      await apiCall(harness.app, { method: "POST", path: API_BASE + "/jobs/first-cancel/cancel" }),
    );
    expect(value).toEqual({ cancelled: true });
  });
});

describe("better-session 的事件定位、修复与体检", () => {
  test("GET /sessions/{id}/events 回命中片段与窗口（事件文本一律 LIKE，条件下推到宿主）", async () => {
    const harness = await start();
    await seed(
      harness,
      "locate-1",
      turnLog(0, 1, { users: [{ id: "locate-u", text: "定位这一段输入" }] }),
    );

    const value = await jsonOf<{
      items: { seq: number; snippet: string; type: string }[];
      total: number;
      window: { fromSeq: number; toSeq: number };
    }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions/locate-1/events",
        query: { text: "定位" },
      }),
    );
    expect(value.items.map((item) => item.seq)).toEqual([2, 3]);
    expect(value.items[0]).toMatchObject({ type: "user/message" });
    expect(value.items[0]?.snippet).toContain("定位");
    expect(value.total).toBe(2);
    expect(value.window).toEqual({ fromSeq: 0, toSeq: 5 });
  });

  test("GET /sessions/{id}/events 的窗口越界把 SESSION_QUERY_INVALID_WINDOW 带到 wire 上（400）", async () => {
    const harness = await start();
    await seed(harness, "locate-oob");

    const failure = await failureOf(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/sessions/locate-oob/events",
        query: { toSeq: 99 },
      }),
    );
    expect(failure.status).toBe(400);
    expect(failure.code).toBe("SESSION_QUERY_INVALID_WINDOW");
  });

  test("POST /sessions/{id}/repairs 修掉坏尾部并回报保留 / 丢弃条数", async () => {
    const harness = await start();
    await seed(harness, "repair-tail", twoTurnLog());
    await corruptEvent(harness, "repair-tail", 4);

    const value = await jsonOf<{
      sessionId: string;
      action: string;
      keptEvents: number;
      droppedEvents: number;
    }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/sessions/repair-tail/repairs",
        body: { action: "drop-tail" },
      }),
    );
    expect(value).toEqual({
      sessionId: "repair-tail",
      action: "drop-tail",
      keptEvents: 4,
      droppedEvents: 8,
    });
    const reader = await harness.app.get(SessionPersistence).open(SessionId("repair-tail"), "read");
    const events = (await reader.read()).events;
    await reader.close();
    expect(events.map((event) => event.seq)).toEqual([0, 1, 2, 3]);
  });

  test("POST /sessions/{id}/repairs 删除未归档的会话带 SESSION_NOT_ARCHIVED（409，删除守卫原样到 wire）", async () => {
    const harness = await start();
    await seed(harness, "repair-kept");

    const failure = await failureOf(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/sessions/repair-kept/repairs",
        body: { action: "delete" },
      }),
    );
    expect(failure.status).toBe(409);
    expect(failure.code).toBe("SESSION_NOT_ARCHIVED");
  });

  test("POST /sessions/{id}/repairs 的非法 action 由载体按 400 拒（pointer 指到 /action）", async () => {
    const harness = await start();
    await seed(harness, "repair-bogus");

    // 修法是三条字面量：wire 上收封闭词表，未知动作是「入参不合法」，要有可分的码与位置。
    const failure = await failureOf(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/sessions/repair-bogus/repairs",
        body: { action: "rebuild" },
      }),
    );
    expect(failure.status).toBe(400);
    expect(failure.code).toBe("VALIDATION_FAILED");
    expect(failure.errors.find((item) => item.pointer === "/action")).toMatchObject({
      location: "body",
    });
  });

  test("GET /consistency 回报体检结果：干净库 ok，扫过的行数给出", async () => {
    const harness = await start();
    await seed(harness, "check-clean", oneTurnLogStepFirst());

    const value = await jsonOf<{
      ok: boolean;
      checked: { sessions: number; events: number };
      issues: readonly unknown[];
    }>(await apiCall(harness.app, { method: "GET", path: API_BASE + "/consistency" }));
    expect(value.ok).toBe(true);
    expect(value.issues).toEqual([]);
    expect(value.checked).toMatchObject({ sessions: 1, events: 6 });
  });

  test("GET /consistency 把派生统计的不一致项列出来（ok 为假）", async () => {
    const harness = await start();
    await seed(harness, "check-drifted", twoTurnLog());
    const sqlite = await openInitializedSqlite(
      join(harness.root, "sessions", "sessions.sqlite"),
      "wal",
    );
    try {
      sqlite.exec("DELETE FROM t_session_counts WHERE f_session_id = 'check-drifted'");
    } finally {
      sqlite.close();
    }

    const value = await jsonOf<{
      ok: boolean;
      issues: { kind: string; subject: string; detail: string }[];
    }>(await apiCall(harness.app, { method: "GET", path: API_BASE + "/consistency" }));
    expect(value.ok).toBe(false);
    const issue = value.issues.find((item) => item.kind === "session-counts-missing");
    expect(issue?.subject).toBe("check-drifted");
    expect(issue?.detail).toContain("f_turns");
  });
});

// 载体本身在装配里（`apiRouterOf` 要能拿到它）：这一条防「清单里漏了 provideApiGroups」。
test("装配里有 api-group 载体（否则端点行挂不上去）", async () => {
  const harness = await start();
  expect(apiRouterOf(harness.app).routes().length).toBe(16);
});
