// 动作面闭环：列表 / 删除 / 导入 / 导出 / 整理 / 用量打在 REST 面（`/api/better-session/v1`）上，
// 归档与取消归档仍委托 `uiWorkspace`；成功路径刷新会话列表，失败路径带出宿主错误码。
//
// 驱动方式是 `BetterSessionApi` + **假 fetch**：URL / 查询串 / JSON 体 / 状态码解码都走真的 `apiClient`，
// 只有最后那一跳（网络）被替掉。
import { bootstrapApplication } from "@morlay/zephyr";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import { ClientConnection } from "@morlay/zephyr-app/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { vi } from "vitest";
import { clientConnectionStub, requestUrlOf } from "../../../__tests__/support/api.ts";
import {
  ConversationManagerController,
  ConversationManagerRequestError,
} from "../conversation-manager.controller.ts";
import { BetterSessionApi } from "../../better-session.api.ts";

interface FetchCall {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly body: Record<string, unknown> | undefined;
}

// 一次应答：状态码（缺省 200）与 JSON 体。
interface Reply {
  readonly status?: number;
  readonly body: unknown;
}

async function controllerWith(
  handler: (call: FetchCall) => Reply | Promise<Reply>,
  options: { workspace?: unknown; sessions?: unknown } = {},
): Promise<{
  face: ConversationManagerController["face"];
  calls: FetchCall[];
  dispose: () => Promise<void>;
}> {
  const calls: FetchCall[] = [];
  const fakeFetch: typeof globalThis.fetch = async (input, init) => {
    const url = requestUrlOf(input);
    const raw: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const body = recordOrUndefined(raw);
    const call: FetchCall = {
      method: init?.method ?? "GET",
      path: url.pathname,
      query: url.searchParams,
      body,
    };
    calls.push(call);
    const reply = await handler(call);
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  };
  const app = await bootstrapApplication({
    providers: [
      { provide: ClientConnection, useValue: clientConnectionStub },
      {
        provide: UiWorkspace,
        useValue: options.workspace ?? {
          archiveSession: async () => undefined,
          unarchiveSession: async () => undefined,
        },
      },
      {
        provide: SessionController,
        useValue: options.sessions ?? { refresh: async () => undefined },
      },
      BetterSessionApi,
      ConversationManagerController,
    ],
    timeoutMs: 8_000,
  });
  // fetch 要在第一次调用之前换掉（`apiClient` 第一次调用时才建）。
  app.get(BetterSessionApi).fetch = fakeFetch;
  return {
    face: app.get(ConversationManagerController).face,
    calls,
    dispose: () => app.dispose(),
  };
}

// JSON 体按记录读（数组 / 标量不算：这些请求的体都是对象）。
function recordOrUndefined(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// 一次失败应答的统一错误体（域码放在错误链第一条，与宿主同一份形状）。
function failure(status: number, code: string, message = code): Reply {
  return {
    status,
    body: { code: status, msg: message, errors: [{ code, message }] },
  };
}

const ROWS = {
  total: 2,
  page: 1,
  pageSize: 20,
  items: [
    {
      sessionId: "s1",
      title: "留下的会话",
      origin: null,
      cwd: "/w",
      createdAt: 1,
      updatedAt: 2,
      archived: false,
      workspace: "工作区一",
    },
    {
      sessionId: "s2",
      title: null,
      origin: "subagent",
      cwd: null,
      createdAt: 1,
      updatedAt: 3,
      archived: true,
      workspace: null,
    },
  ],
};

describe("对话管理动作面", () => {
  test("列表打 GET /sessions 并带回分页与行", async () => {
    const { face, calls, dispose } = await controllerWith(() => ({ body: ROWS }));
    try {
      const page = await face.listRows({ page: 1, pageSize: 20 });
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ method: "GET", path: "/api/better-session/v1/sessions" });
      expect(Object.fromEntries(calls[0]?.query ?? [])).toEqual({ page: "1", pageSize: "20" });
      expect(page.total).toBe(2);
      expect(page.items.map((row) => row.sessionId)).toEqual(["s1", "s2"]);
    } finally {
      await dispose();
    }
  });

  test("列表响应不可用时给出失败原因", async () => {
    const { face, dispose } = await controllerWith(() => ({ body: { total: 0 } }));
    try {
      await expect(face.listRows()).rejects.toThrow("会话列表响应不可用");
    } finally {
      await dispose();
    }
  });

  test("归档与取消归档委托 uiWorkspace", async () => {
    const archived: string[] = [];
    const unarchived: string[] = [];
    const { face, dispose } = await controllerWith(() => ({ body: ROWS }), {
      workspace: {
        archiveSession: async (sessionId: string) => {
          archived.push(sessionId);
        },
        unarchiveSession: async (sessionId: string) => {
          unarchived.push(sessionId);
        },
      },
    });
    try {
      await face.archive("s1");
      await face.unarchive("s2");
      expect(archived).toEqual(["s1"]);
      expect(unarchived).toEqual(["s2"]);
    } finally {
      await dispose();
    }
  });

  test("归档失败时把 workspace 的未知会话折成会话不存在（页面据此给可读原因）", async () => {
    const { face, dispose } = await controllerWith(() => ({ body: ROWS }), {
      workspace: {
        archiveSession: async () => {
          throw Object.assign(
            new Error("workspace session archive failed: session/not-found: gone"),
            {
              name: "WorkspaceArchiveError",
              rpcError: { code: "session/not-found", message: 'session "gone" not found' },
            },
          );
        },
        unarchiveSession: async () => undefined,
      },
    });
    try {
      await expect(face.archive("gone")).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
    } finally {
      await dispose();
    }
  });

  test("删除打 DELETE /sessions/{id} 并刷新会话列表", async () => {
    const sessions = { refresh: vi.fn(async () => undefined) };
    const { face, calls, dispose } = await controllerWith(() => ({ body: { deleted: "s1" } }), {
      sessions,
    });
    try {
      await face.remove("s1");
      expect(calls).toMatchObject([
        { method: "DELETE", path: "/api/better-session/v1/sessions/s1" },
      ]);
      expect(sessions.refresh).toHaveBeenCalledTimes(1);
    } finally {
      await dispose();
    }
  });

  test("删除失败时带出宿主错误码且不刷新", async () => {
    const sessions = { refresh: vi.fn(async () => undefined) };
    const { face, dispose } = await controllerWith(
      () => failure(409, "SESSION_NOT_ARCHIVED", "not archived"),
      { sessions },
    );
    try {
      await expect(face.remove("s1")).rejects.toBeInstanceOf(ConversationManagerRequestError);
      await expect(face.remove("s1")).rejects.toMatchObject({ code: "SESSION_NOT_ARCHIVED" });
      expect(sessions.refresh).not.toHaveBeenCalled();
    } finally {
      await dispose();
    }
  });

  test("导入 zip 走 base64 载荷并在导入后刷新", async () => {
    const sessions = { refresh: vi.fn(async () => undefined) };
    const { face, calls, dispose } = await controllerWith(
      () => ({ status: 201, body: { sessionId: "session-imported" } }),
      { sessions },
    );
    try {
      const file = new File([new Uint8Array([1, 2, 3])], "session.zip", {
        type: "application/zip",
      });
      expect(await face.importZip(file)).toBe("session-imported");
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        method: "POST",
        path: "/api/better-session/v1/session-imports",
      });
      const zip = calls[0]?.body?.["zip"];
      expect(typeof zip).toBe("string");
      expect(String(zip)).not.toContain(",");
      // 导入只有一条路：请求里不带覆盖目标（覆盖是端点的能力，页面不给入口）。
      expect(calls[0]?.body?.["sessionId"]).toBeUndefined();
      expect(sessions.refresh).toHaveBeenCalledTimes(1);
    } finally {
      await dispose();
    }
  });

  test("导入阶段按读取 → 写入回调", async () => {
    const stages: string[] = [];
    const { face, dispose } = await controllerWith(() => ({
      status: 201,
      body: { sessionId: "session-new" },
    }));
    try {
      const file = new File([new Uint8Array([1, 2, 3])], "session.zip", {
        type: "application/zip",
      });
      await face.importZip(file, {
        onStage: (stage) => {
          stages.push(stage);
        },
      });
      expect(stages).toEqual(["reading", "committing"]);
    } finally {
      await dispose();
    }
  });

  test("取消导入：abort 信号翻成一次 POST /jobs/{jobId}/cancel，作业身份与 import 请求上的那个是同一个", async () => {
    const controller = new AbortController();
    const { face, calls, dispose } = await controllerWith((call) => {
      if (call.path === "/api/better-session/v1/session-imports") {
        // 用户在提交阶段点了取消：宿主据此把这次作业置位。
        controller.abort();
        return failure(422, "SESSION_IMPORT_CANCELLED", "cancelled");
      }
      return { body: { cancelled: true } };
    });
    try {
      const file = new File([new Uint8Array([1, 2, 3])], "session.zip", {
        type: "application/zip",
      });
      await expect(face.importZip(file, { signal: controller.signal })).rejects.toMatchObject({
        code: "SESSION_IMPORT_CANCELLED",
      });
      const jobId = calls.find((call) => call.path.endsWith("/session-imports"))?.body?.["jobId"];
      expect(jobId, "作业身份由调用方给（宿主不铸 id）").toBeTruthy();
      // 取消是另一条调用（fire-and-forget）：等它落地再比。
      await vi.waitFor(() => {
        expect(calls.some((call) => call.path.endsWith("/cancel"))).toBe(true);
      });
      const cancel = calls.find((call) => call.path.endsWith("/cancel"));
      expect(cancel).toMatchObject({
        method: "POST",
        path: "/api/better-session/v1/jobs/" + String(jobId) + "/cancel",
      });
    } finally {
      await dispose();
    }
  });

  test("导出落到浏览器下载：拿到 zip 后触发一次 anchor 点击", async () => {
    const created: string[] = [];
    const downloaded: string[] = [];
    // 直接装到 `URL` 上（`defineProperty` 不需要先把它断言成另一个形状）。
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: () => {
        const url = "blob:mock-" + String(created.length);
        created.push(url);
        return url;
      },
    });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloaded.push(this.download);
    });
    const { face, calls, dispose } = await controllerWith(() => ({
      body: { filename: "s1.zip", zip: btoa("zip-bytes") },
    }));
    try {
      await face.exportZip("s1");
      expect(calls).toMatchObject([
        { method: "GET", path: "/api/better-session/v1/sessions/s1/export" },
      ]);
      expect(created).toHaveLength(1);
      expect(downloaded).toEqual(["s1.zip"]);
    } finally {
      await dispose();
      Reflect.deleteProperty(URL, "createObjectURL");
      Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  });

  test("按筛选结果批量导出：命中集逐页收全，再逐条落成下载", async () => {
    const created: string[] = [];
    const downloaded: string[] = [];
    // 直接装到 `URL` 上（`defineProperty` 不需要先把它断言成另一个形状）。
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: () => {
        const url = "blob:mock-" + String(created.length);
        created.push(url);
        return url;
      },
    });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloaded.push(this.download);
    });
    const { face, calls, dispose } = await controllerWith((call) => {
      if (call.path === "/api/better-session/v1/sessions") {
        const page = numberQuery(call, "page");
        const ids = page === 1 ? ["s1", "s2"] : ["s3"];
        return {
          body: {
            page,
            pageSize: 200,
            total: 3,
            items: ids.map((sessionId) => ({
              sessionId,
              title: sessionId,
              origin: null,
              cwd: "/w",
              createdAt: 1,
              updatedAt: 2,
              archived: false,
              workspace: "工作区一",
            })),
          },
        };
      }
      return {
        body: {
          items: ["s1", "s2", "s3"].map((sessionId) => ({
            sessionId,
            ok: true,
            filename: sessionId + ".zip",
            zip: btoa("zip-bytes"),
          })),
        },
      };
    });
    try {
      const result = await face.exportFiltered({ query: "会话", archived: "only" });
      // 一页一页收 id（端点每页上限 200），最后一枪带全部 id 批量导出。
      expect(calls.map((call) => call.method + " " + call.path)).toEqual([
        "GET /api/better-session/v1/sessions",
        "GET /api/better-session/v1/sessions",
        "POST /api/better-session/v1/session-exports",
      ]);
      expect(calls[0]?.query.get("archived")).toBe("only");
      expect(calls[2]?.body).toEqual({ sessionIds: ["s1", "s2", "s3"] });
      // 每条一份文件，文件名由宿主给（按会话）。
      expect(result.items).toHaveLength(3);
      expect(downloaded).toEqual(["s1.zip", "s2.zip", "s3.zip"]);
    } finally {
      await dispose();
      Reflect.deleteProperty(URL, "createObjectURL");
      Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  });

  test("批量导入：多个 zip 一次请求，逐条结果交回并刷新", async () => {
    const sessions = { refresh: vi.fn(async () => undefined) };
    const { face, calls, dispose } = await controllerWith(
      () => ({
        body: {
          items: [
            { ok: true, sessionId: "new-1", filename: "session.v3.jsonl" },
            { ok: false, code: "SESSION_IMPORT_NO_ARTIFACT" },
          ],
        },
      }),
      { sessions },
    );
    try {
      const files = [
        new File([new Uint8Array([1])], "a.zip", { type: "application/zip" }),
        new File([new Uint8Array([2])], "b.zip", { type: "application/zip" }),
      ];
      const result = await face.importMany(files);
      expect(calls.map((call) => call.method + " " + call.path)).toEqual([
        "POST /api/better-session/v1/session-imports/batch",
      ]);
      const zips = calls[0]?.body?.["zips"];
      if (!Array.isArray(zips)) throw new TypeError("[controller spec] 请求里没有 zips");
      expect(zips).toHaveLength(2);
      // wire 只走 JSON：每个包都是不带 data-url 头的 base64。
      expect(zips.every((zip) => typeof zip === "string" && !zip.includes(","))).toBe(true);
      expect(result.items).toHaveLength(2);
      expect(sessions.refresh).toHaveBeenCalledTimes(1);
    } finally {
      await dispose();
    }
  });

  test("用量统计打 GET /usage 并把范围带上", async () => {
    const totals = {
      turns: 2,
      steps: 2,
      userInputs: 2,
      toolCalls: 1,
      inputTokens: 100,
      outputTokens: 65,
      cacheReadTokens: 0,
      reasoningTokens: 0,
      totalTokens: 165,
    };
    const { face, calls, dispose } = await controllerWith(() => ({
      body: { totals, subagent: totals, human: totals, buckets: [], sessions: [] },
    }));
    try {
      const report = await face.loadUsage("week");
      expect(calls).toMatchObject([{ method: "GET", path: "/api/better-session/v1/usage" }]);
      expect(Object.fromEntries(calls[0]?.query ?? [])).toEqual({ range: "week" });
      expect(report.totals.totalTokens).toBe(165);
    } finally {
      await dispose();
    }
  });

  test("用量统计响应不可用时给出失败原因", async () => {
    const { face, dispose } = await controllerWith(() => ({
      body: { totals: {} },
    }));
    try {
      await expect(face.loadUsage("all")).rejects.toThrow("用量统计响应不可用");
    } finally {
      await dispose();
    }
  });
});

// 一个 query 参数按整数读（读不到 / 不是整数就抛：判据里不能悄悄落到默认页）。
function numberQuery(call: FetchCall, name: string): number {
  const raw = call.query.get(name);
  const value = raw === null ? Number.NaN : Number(raw);
  if (!Number.isInteger(value))
    throw new TypeError("[controller spec] 查询串里的 " + name + " 不是整数");
  return value;
}
