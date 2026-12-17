// 长任务的取消面：`POST /jobs/{jobId}/cancel` 给在飞的作业置位，导入 / 整理带着作业身份起手。
//
// 判据都落在 wire 上（REST 路径 / 状态码 / 统一错误体的域码）：取消是另一条调用，
// 结果只有「域码」一条通道——所以「取消」与别的失败一样按码分派。
import { SessionId } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { API_BASE, apiCall, failureOf, jsonOf } from "../../__tests__/support/api.ts";
import { startHarness, type Harness } from "../../__tests__/support/host.ts";
import { meta, oneTurnLogStepFirst } from "@morlay/dsh-session/testing";

async function start(): Promise<Harness> {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return harness;
}

// 轮询维护作业直到收口（异步作业：提交回 jobId，阶段与报告随状态交回）。
async function untilOrganizeSettled(
  harness: Harness,
  jobId: string,
): Promise<{ stage: string; code?: string; report?: { vacuumed: boolean } }> {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    const status = await jsonOf<{
      stage: string;
      done: boolean;
      error?: { code: string };
      report?: { vacuumed: boolean };
    }>(
      await apiCall(harness.app, {
        method: "GET",
        path: API_BASE + "/maintenance-jobs/" + jobId,
      }),
    );
    if (status.done) {
      return {
        stage: status.stage,
        ...(status.error === undefined ? {} : { code: status.error.code }),
        ...(status.report === undefined ? {} : { report: status.report }),
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("整理作业没有在预期时间内收口：" + jobId);
}

async function seed(harness: Harness, id: string): Promise<void> {
  const handle = await harness.app.get(SessionPersistence).create(meta(id, "/work"));
  await handle.append(oneTurnLogStepFirst());
  await handle.close();
}

describe("better-session 的取消面", () => {
  test("cancel 记下先到一步的取消：随后带同一 jobId 的覆盖导入带 SESSION_IMPORT_CANCELLED（422），目标会话原样", async () => {
    const harness = await start();
    await seed(harness, "target");
    const exported = await jsonOf<{ zip: string }>(
      await apiCall(harness.app, { method: "GET", path: API_BASE + "/sessions/target/export" }),
    );

    // 取消比请求先到（用户点得比 wire 快）：宿主得记下这条 id。
    expect(
      await jsonOf<{ cancelled: boolean }>(
        await apiCall(harness.app, { method: "POST", path: API_BASE + "/jobs/job-1/cancel" }),
      ),
    ).toEqual({ cancelled: true });

    const failure = await failureOf(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/session-imports",
        body: { zip: exported.zip, sessionId: "target", jobId: "job-1" },
      }),
    );
    expect(failure.status, "取消要在解包与提交之前生效").toBe(422);
    expect(failure.code).toBe("SESSION_IMPORT_CANCELLED");

    // 目标会话原样：覆盖导入是一次事务，取消落在开事务之前。
    const reader = await harness.app.get(SessionPersistence).open(SessionId("target"), "read");
    const events = (await reader.read()).events;
    await reader.close();
    expect(events).toHaveLength(6);
  });

  test("取消整理：带 SESSION_ORGANIZE_CANCELLED，库里一行没动", async () => {
    const harness = await start();
    await seed(harness, "org-keep");

    // 取消比提交先到：作业一起手就带 SESSION_ORGANIZE_CANCELLED，状态里能读到。
    await jsonOf(
      await apiCall(harness.app, { method: "POST", path: API_BASE + "/jobs/org-1/cancel" }),
    );
    const submitted = await jsonOf<{ jobId: string }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/maintenance-jobs",
        body: { kind: "organize", jobId: "org-1" },
      }),
      202,
    );
    const status = await untilOrganizeSettled(harness, submitted.jobId);
    expect(status.stage).toBe("failed");
    expect(status.code).toBe("SESSION_ORGANIZE_CANCELLED");

    const rows = await jsonOf<{ items: { sessionId: string }[] }>(
      await apiCall(harness.app, { method: "GET", path: API_BASE + "/sessions", query: {} }),
    );
    expect(rows.items.map((item) => item.sessionId)).toEqual(["org-keep"]);
  });

  test("取消之后维护门已退出：再提交一次整理照样跑完", async () => {
    const harness = await start();
    await jsonOf(
      await apiCall(harness.app, { method: "POST", path: API_BASE + "/jobs/org-2/cancel" }),
    );
    const cancelled = await jsonOf<{ jobId: string }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/maintenance-jobs",
        body: { kind: "organize", jobId: "org-2" },
      }),
      202,
    );
    const failed = await untilOrganizeSettled(harness, cancelled.jobId);
    expect(failed.stage).toBe("failed");

    // 门在 finally 里退出：下一次提交能一路跑到 done（否则会永远排队）。
    const retried = await jsonOf<{ jobId: string }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/maintenance-jobs",
        body: { kind: "organize" },
      }),
      202,
    );
    const done = await untilOrganizeSettled(harness, retried.jobId);
    expect(done.stage).toBe("done");
  });

  test("没有 jobId 的整理照旧跑完（取消面是加法，不是替换）", async () => {
    const harness = await start();
    const submitted = await jsonOf<{ jobId: string }>(
      await apiCall(harness.app, {
        method: "POST",
        path: API_BASE + "/maintenance-jobs",
        body: { kind: "organize" },
      }),
      202,
    );
    const status = await untilOrganizeSettled(harness, submitted.jobId);
    expect(status.stage).toBe("done");
    expect(status.report?.vacuumed).toBe(true);
  });
});
