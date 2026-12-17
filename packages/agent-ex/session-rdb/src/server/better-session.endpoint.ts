// `better-session` 组的宿主实现：把 REST 契约的十六条操作翻成能力面的调用，并把这一组挂到 `/api` 的
// 载体上（`ApiRouter.attach`；卸载时摘掉自己的路由）。
//
// 注册在**这一行自己**的 `onInit`：契约类的 `@ApiGroup` 只是声明，挂载点只有这里一处。
// 这一行拥有的是「结果 / 失败 → `ApiResult` / `StatusError`」的翻译；wire 匹配与准入归载体与 `ConnectionDefault`。
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import {
  SessionAgentControl,
  SessionConflict,
  SessionBadRequest,
  SessionNotFound,
  SessionStoreError,
  SessionUnprocessable,
  asRdbStore,
  type SessionRdbStore,
  type SessionStoreFailure,
} from "@morlay/session-rdb/contract";
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import { ApiRouter, StatusError, ok, type ApiResult } from "@morlay/zephyr-app/api";
import { failureCodeOf, parseUsageRange, resolveUsageSince, throwIfCancelled } from "@morlay/session-rdb";
import { MAX_IMPORT_ZIP_BYTES } from "@morlay/session-rdb";
import {
  BetterSessionEndpoint,
  cutOf,
  toPromptParts,
  type MaintenanceJobRequest,
  type SessionLocateQuery,
  type SessionBulkDeleteRequest,
  type SessionBulkDeleteValue,
  type SessionCancelValue,
  type SessionDeleteValue,
  type SessionExportManyValue,
  type SessionExportValue,
  type SessionImportManyRequest,
  type SessionImportManyValue,
  type SessionImportRequest,
  type SessionImportValue,
  type SessionOrganizeReportValue,
  type SessionOrganizeStatusValue,
  type SessionOrganizeValue,
  type SessionRepairBody,
  type SessionRewindBody,
  type SessionRewindValue,
  type SessionRowsRequest,
  type SessionRowsValue,
  type SessionUsageRequest,
  type SessionUsageValue,
} from "@morlay/session-rdb/endpoint";
import type {
  ConsistencyReport,
  SessionLibraryStatusValue,
  SessionLocateValue,
  SessionRepairValue,
} from "@morlay/session-rdb/contract";
import { SessionAdminJobs } from "./session-admin-jobs.service.ts";
import { OrganizeJobs } from "./organize-jobs.ts";

const MAX_PAGE_SIZE = 200;
const DEFAULT_PAGE_SIZE = 20;
// 页码上限：offset 由它算出来，一个离谱的页码等于让库把整表扫一遍。
const MAX_PAGE = 10_000;
// base64 比二进制大约 4/3；先按字符数挡一遍，避免为一个必然被拒的包先分配几十 MB。
const MAX_IMPORT_BASE64_CHARS = Math.ceil((MAX_IMPORT_ZIP_BYTES * 4) / 3) + 4;
const USAGE_RANGES = new Set(["day", "week", "7d", "30d", "90d", "all"]);

// 资源位置的基路径（`Location` 头与 `POST` 的 201/202 同一条口径）。
const SESSIONS_PATH = "/api/better-session/v1/sessions/";
const MAINTENANCE_JOBS_PATH = "/api/better-session/v1/maintenance-jobs/";

// 域码 → HTTP 状态档：参数 / 窗口非法 400、会话（或日志里的目标）不存在 404、与状态冲突 409、其余 422。
const BAD_REQUEST_CODES: ReadonlySet<SessionStoreFailure> = new Set([
  "SESSION_ROWS_INVALID_PAGE",
  "SESSION_USAGE_INVALID_RANGE",
  "SESSION_QUERY_INVALID_WINDOW",
  "SESSION_QUERY_READ_WINDOW_MAX",
  "SESSION_REPAIR_INVALID_ACTION",
  "SESSION_REWIND_OUT_OF_RANGE",
]);
const NOT_FOUND_CODES: ReadonlySet<SessionStoreFailure> = new Set([
  "SESSION_NOT_FOUND",
  "SESSION_QUERY_SESSION_NOT_FOUND",
  "SESSION_QUERY_EVENT_NOT_FOUND",
  "SESSION_EDIT_TARGET_NOT_FOUND",
]);
const CONFLICT_CODES: ReadonlySet<SessionStoreFailure> = new Set([
  "SESSION_NOT_ARCHIVED",
  "SESSION_LIVE",
  "SESSION_IMPORT_LIVE",
  "SESSION_ORGANIZE_LIVE",
  "SESSION_REWIND_LIVE",
  "SESSION_REWIND_TAKEN",
  "SESSION_CONCURRENT_WRITER",
  "SESSION_PREFIX_IN_USE",
]);

// zip 的 base64 编码：wire 只走 JSON。
function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function fromBase64(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, "base64"));
}

// 作业身份：页面不给时宿主自己铸一个（随机后缀，够用且不引入新的依赖面）。
function nextJobId(): string {
  return "organize-" + Math.random().toString(36).slice(2) + "-" + String(Date.now());
}

// 域失败翻成四档业务错误（域码原样带进统一错误体的 `errors[0].code`）；已经是 `StatusError` 与意外错误原样抛。
function toWireError(error: unknown): unknown {
  if (error instanceof StatusError) return error;
  const code = failureCodeOf(error);
  if (code === undefined) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (BAD_REQUEST_CODES.has(code)) return new SessionBadRequest(code, message);
  if (NOT_FOUND_CODES.has(code)) return new SessionNotFound(code, message);
  if (CONFLICT_CODES.has(code)) return new SessionConflict(code, message);
  return new SessionUnprocessable(code, message);
}

// 一次动作的失败翻译（每个方法共用这一道口）。
async function wired<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw toWireError(error);
  }
}

@Injectable()
export class BetterSessionEndpointDefault
  extends BetterSessionEndpoint
  implements OnInit, OnDispose
{
  private readonly persistence = inject(SessionPersistence);

  // 可选：只有数据面的装配（纯端点测试、只跑库的宿主）里没有它，那时只重写日志、不停 agent。
  private readonly agents = inject.optional(SessionAgentControl);

  private readonly router = inject(ApiRouter);

  private readonly jobs = new SessionAdminJobs();

  // 整理作业表（内存，一个端点实例一份）：阶段 / 已用时 / 最终报告。重启即失，用户重按即可。
  private readonly organizeJobs = new OrganizeJobs();

  // 已经起过后台跑的作业（重复提交只订阅，不再起第二个）。
  private readonly organizeStarted = new Set<string>();

  // 注销函数：`attach` 的返回（卸载时把这一组的路由摘掉）。
  private detach: (() => void) | undefined;

  onInit(_ctx: Context): void {
    this.detach = this.router.attach(BetterSessionEndpoint, this);
  }

  onDispose(): void {
    const detach = this.detach;
    this.detach = undefined;
    if (detach !== undefined) detach();
  }

  override async listSessions(params: SessionRowsRequest): Promise<ApiResult<SessionRowsValue>> {
    return await wired(async () => {
      const page =
        Number.isSafeInteger(params.page) && (params.page ?? 0) > 0 ? params.page! : 1;
      if (page > MAX_PAGE) {
        throw new SessionStoreError(
          "SESSION_ROWS_INVALID_PAGE",
          `page ${String(page)} exceeds the supported maximum ${String(MAX_PAGE)}`,
        );
      }
      const requested = params.pageSize;
      const pageSize =
        Number.isSafeInteger(requested) && (requested ?? 0) > 0
          ? Math.min(requested!, MAX_PAGE_SIZE)
          : DEFAULT_PAGE_SIZE;
      const listed = await asRdbStore(this.persistence).listRows({
        ...(params.query === undefined ? {} : { query: params.query }),
        ...(params.includeSubagents === undefined
          ? {}
          : { includeSubagents: params.includeSubagents }),
        ...(params.updatedAfter === undefined ? {} : { updatedAfter: params.updatedAfter }),
        ...(params.updatedBefore === undefined ? {} : { updatedBefore: params.updatedBefore }),
        ...(params.origin === undefined ? {} : { origin: params.origin }),
        ...(params.archived === undefined ? {} : { archived: params.archived }),
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      return ok({
        items: listed.items,
        total: listed.total,
        page,
        pageSize,
        ...(listed.searchStage === undefined ? {} : { searchStage: listed.searchStage }),
      });
    });
  }

  override async deleteSession(params: { sessionId: string }): Promise<ApiResult<SessionDeleteValue>> {
    return await wired(async () => {
      // 三条拒绝理由的码原样带到 wire 上（客户端按它分派，不解析文案）。
      await asRdbStore(this.persistence).deleteSession(params.sessionId);
      return ok({ deleted: params.sessionId });
    });
  }

  override async bulkDeleteSessions(
    params: SessionBulkDeleteRequest,
  ): Promise<ApiResult<SessionBulkDeleteValue>> {
    return await wired(async () => {
      // 逐条结算：单条的拒绝（未归档 / 运行中 / 不存在）是结果里的码，不是整批失败。
      const result = await asRdbStore(this.persistence).bulkDelete([...params.sessionIds]);
      return ok({ items: result.items });
    });
  }

  override async createSessionImport(
    params: { body: SessionImportRequest },
  ): Promise<ApiResult<SessionImportValue>> {
    return await wired(async () => {
      const request = params.body;
      const job = this.jobs.begin(request.jobId);
      try {
        // 先按 base64 字符数挡一遍，再解码：否则一个必然被拒的包会先占满宿主内存。
        if (request.zip.length > MAX_IMPORT_BASE64_CHARS) {
          throw new SessionStoreError(
            "SESSION_IMPORT_TOO_LARGE",
            "imported zip exceeds the size limit",
          );
        }
        const zip = fromBase64(request.zip);
        // 取消点在存储侧（解包之前、提交之前）：这里只把作业的 signal 交下去。
        const sessionId = await asRdbStore(this.persistence).importZip(
          zip,
          request.sessionId,
          job.signal,
        );
        return ok(
          { sessionId },
          {
            status: 201,
            headers: { Location: SESSIONS_PATH + encodeURIComponent(sessionId) },
          },
        );
      } finally {
        job.done();
      }
    });
  }

  override async createSessionImportsBatch(
    params: { body: SessionImportManyRequest },
  ): Promise<ApiResult<SessionImportManyValue>> {
    return await wired(async () => {
      const request = params.body;
      const job = this.jobs.begin(request.jobId);
      try {
        // 单条的字节上限在存储面的解析里判（逐条带码），这里只负责解码。
        const zips = [...request.zips].map((value) => fromBase64(value));
        const result = await asRdbStore(this.persistence).importMany(zips, job.signal);
        return ok({ items: result.items });
      } finally {
        job.done();
      }
    });
  }

  override async exportSession(
    params: { sessionId: string },
  ): Promise<ApiResult<SessionExportValue>> {
    return await wired(async () => {
      const raw = await asRdbStore(this.persistence).readRaw(params.sessionId);
      if (raw === undefined) {
        throw new SessionStoreError(
          "SESSION_NOT_FOUND",
          `session "${params.sessionId}" not found`,
        );
      }
      const zip = await zipSingleFile(raw.filename, raw.content);
      return ok({ filename: `${params.sessionId}.zip`, zip: toBase64(zip) });
    });
  }

  override async exportSessions(
    params: { body: { readonly sessionIds: readonly string[] } },
  ): Promise<ApiResult<SessionExportManyValue>> {
    return await wired(async () => {
      // 逐条结算：存储面已经按条折好结果，这里只把每条的内容打成一份单文件 zip。
      const result = await asRdbStore(this.persistence).exportMany([...params.body.sessionIds]);
      const items: SessionExportManyValue["items"][number][] = [];
      for (const item of result.items) {
        if (!item.ok || item.filename === undefined || item.content === undefined) {
          items.push({
            sessionId: item.sessionId,
            ok: false,
            ...(item.code === undefined ? {} : { code: item.code }),
          });
          continue;
        }
        const zip = await zipSingleFile(item.filename, item.content);
        items.push({
          sessionId: item.sessionId,
          ok: true,
          filename: `${item.sessionId}.zip`,
          zip: toBase64(zip),
        });
      }
      return ok({ items });
    });
  }

  // 维护作业（整理 / 压缩）：**异步**，提交即返回 jobId（6 GB 库上十几分钟，同步等它等于把页面卡死），
  // 进度与报告由 `GET /maintenance-jobs/{jobId}` 轮询。同一个库同一时刻只有一个整理（重复提交拿回同一个 jobId）。
  override async createMaintenanceJob(
    params: { body: MaintenanceJobRequest },
  ): Promise<ApiResult<SessionOrganizeValue>> {
    return await wired(async () => {
      const request = params.body;
      const jobId = this.organizeJobs.begin(request.jobId ?? nextJobId());
      if (!this.organizeStarted.has(jobId)) {
        this.organizeStarted.add(jobId);
        // 不 await：作业在后台跑，提交只回身份。
        if (request.kind === "vacuum") void this.runVacuum(jobId);
        else void this.runOrganize(jobId, request);
      }
      return ok(
        { jobId },
        {
          status: 202,
          headers: { Location: MAINTENANCE_JOBS_PATH + encodeURIComponent(jobId) },
        },
      );
    });
  }

  override async getMaintenanceJob(
    params: { jobId: string },
  ): Promise<ApiResult<SessionOrganizeStatusValue>> {
    return await wired(async () => {
      const status = this.organizeJobs.status(params.jobId);
      if (status === undefined) {
        throw new SessionNotFound("SESSION_NOT_FOUND", "unknown maintenance job " + params.jobId);
      }
      return ok(status);
    });
  }

  override async cancelJob(params: { jobId: string }): Promise<ApiResult<SessionCancelValue>> {
    return await wired(async () => ok({ cancelled: this.jobs.cancel(params.jobId) }));
  }

  override async getLibraryStatus(): Promise<
    ApiResult<SessionLibraryStatusValue>
  > {
    // 计数与阈值都在能力面上算（端点只转发）——面边界不允许 server 直穿 data。
    return await wired(async () => ok(await asRdbStore(this.persistence).libraryStatus()));
  }

  override async getConsistency(): Promise<ApiResult<ConsistencyReport>> {
    return await wired(async () => {
      // 体检只读：报告原样过 wire（不在这里做任何修）。
      const report = await asRdbStore(this.persistence).checkConsistency();
      return ok({ ok: report.ok, checked: report.checked, issues: report.issues });
    });
  }

  override async repairSession(
    params: { sessionId: string; body: SessionRepairBody },
  ): Promise<ApiResult<SessionRepairValue>> {
    return await wired(async () => {
      // 三个修法各自带码：删除走既有守卫（未归档 / 运行中），定位类错误由存储面给。
      return ok(
        await asRdbStore(this.persistence).repairSession(params.sessionId, params.body.action),
      );
    });
  }

  override async locateSessionEvents(
    params: SessionLocateQuery & { sessionId: string },
  ): Promise<ApiResult<SessionLocateValue>> {
    return await wired(async () => {
      // 只有会话身份在路径上，其余条件原样下推（窗口的合法性由存储面判，端点不重复一套）。
      const { sessionId, ...query } = params;
      return ok(await asRdbStore(this.persistence).locateEvents(sessionId, query));
    });
  }

  override async getUsage(params: SessionUsageRequest): Promise<ApiResult<SessionUsageValue>> {
    return await wired(async () => {
      // 未知范围显式拒绝：静默降级成「全部」会让用户以为看的是本日数据。
      const range = params.range ?? "all";
      if (!USAGE_RANGES.has(range)) {
        throw new SessionStoreError(
          "SESSION_USAGE_INVALID_RANGE",
          `unsupported usage range "${range}"`,
        );
      }
      const since = resolveUsageSince(parseUsageRange(range), Date.now());
      return ok(await asRdbStore(this.persistence).usageReport(since));
    });
  }

  override async rewindSession(
    params: { sessionId: string; body: SessionRewindBody },
  ): Promise<ApiResult<SessionRewindValue>> {
    return await wired(async () => {
      const target = targetOf(params.body);
      await this.stopAgent(params.sessionId);
      const store = asRdbStore(this.persistence);
      const outcome =
        "atSeq" in target
          ? await store.rewindSession(
              params.sessionId,
              target.atSeq,
              params.body.restore === undefined ? {} : { restore: params.body.restore },
            )
          : await this.recall(store, params.sessionId, target, params.body.replay === true);
      // 游标跟着日志走：`lastTurn` 是保留段里最后一个 `turn/start` 的号。
      if (params.body.restore !== true && outcome.lastTurn !== undefined) {
        this.agents?.resetTurnCursor(params.sessionId, outcome.lastTurn);
      }
      return ok(outcome);
    });
  }

  // 整理作业的后台跑：阶段回报进作业表，报告 / 失败码也落在那里。
  private async runOrganize(
    jobId: string,
    request: MaintenanceJobRequest,
  ): Promise<void> {
    const job = this.jobs.begin(jobId);
    try {
      // 取消点在**停 agent 之前**：取消整理不该留下「被我们停掉的那几个 turn」。
      throwIfCancelled(job.signal, "SESSION_ORGANIZE_CANCELLED", "organize was cancelled");
      const stoppedAgents = await this.stopRunningAgents(job.signal);
      const report = await asRdbStore(this.persistence).organize(job.signal, {
        ...(request.vacuum === undefined ? {} : { vacuum: request.vacuum }),
        onStage: (stage) => {
          this.organizeJobs.stage(jobId, stage);
        },
        // 阶段内进度（每批一次）与回执身份：实时进度走内存作业表，回执表负责事后核对。
        jobId,
        onProgress: (progress: { done: number; total: number }) => {
          this.organizeJobs.progressOf(jobId, { done: progress.done, total: progress.total });
        },
      });
      const finished: SessionOrganizeReportValue = {
        stoppedAgents,
        ...report,
        vacuumed: request.vacuum !== false,
      };
      this.organizeJobs.finish(jobId, finished);
    } catch (error: unknown) {
      this.organizeJobs.fail(jobId, {
        code: failureCodeOf(error) ?? "SESSION_ORGANIZE_FAILED",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.organizeStarted.delete(jobId);
      job.done();
    }
  }

  // 后台跑一次压缩：前后各收一次 WAL（前：别带大 WAL 进去；后：把 VACUUM 写出的 WAL 收掉）。
  private async runVacuum(jobId: string): Promise<void> {
    const job = this.jobs.begin(jobId);
    try {
      // 三段阶段与耗时都在能力面上（`vacuumDatabase`），这里只把阶段同步给作业状态。
      const result = await asRdbStore(this.persistence).vacuumDatabase({
        onStage: (stage) => {
          this.organizeJobs.stage(jobId, stage);
        },
      });
      this.organizeJobs.finish(jobId, {
        stoppedAgents: 0,
        orphanSessions: 0,
        orphanEvents: 0,
        rebuiltSessions: 0,
        vacuumed: true,
        reclaimedBytes: result.reclaimedBytes,
        durations: result.durations,
      });
    } catch (error: unknown) {
      this.organizeJobs.fail(jobId, {
        code: failureCodeOf(error) ?? "SESSION_ORGANIZE_FAILED",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.organizeStarted.delete(jobId);
      job.done();
    }
  }

  // 整理数据要重写事件与统计表，运行中的写路径必须先停下来。
  // 每个 agent 之前都看一次取消：取消落在中途时，后面那几个就不停（已停的 turn 保留待发输入）。
  // 闲置但还开着写句柄的会话不在这里处理：那由存储层的维护门挡住写（见 organize 的判据），
  // 不能为了整理把用户切走的会话拆掉——那会让「切回来」变成一次冷开。
  private async stopRunningAgents(signal: AbortSignal | undefined): Promise<number> {
    const running = this.agents?.list() ?? [];
    for (const agent of running) {
      throwIfCancelled(signal, "SESSION_ORGANIZE_CANCELLED", "organize was cancelled");
      agent.cancel?.({ kind: "user" }, { keepInbox: true });
    }
    await Promise.all(running.map((agent) => agent.whenIdle()));
    return running.length;
  }

  /**
   * 撤回一条消息：切点、重放范围与闭合从日志算，截断之后把后缀写回同一个会话。
   *
   * 顺序是硬的：先停 agent（截断之后不能再让旧轮往下跑），再读日志（读到的是停下来的那份），
   * **再判重放的内容投不投得回去**（判在截断之前：判在之后等于把它交给一次不可逆的动作），
   * 再截断、再写回。写回失败原样抛（带码）——不留「截断成功、后缀没写回」的静默半状态。
   * @param store - 数据面（日志读写口）。
   * @param sessionId - 会话。
   * @param target - 目标：消息自身的 seq，或**消息身份**（上游那个面只知道身份）。
   * @param replay - 这次动作要不要把内容重放回会话（重试那一支）：要，就先验内容投得回 wire。
   * @returns 写口的结果加上写回条数。
   */
  private async recall(
    store: SessionRdbStore,
    sessionId: string,
    target: { readonly eventSeq: number } | { readonly retractedUserMessageId: string },
    replay: boolean,
  ): Promise<SessionRewindValue> {
    // 在途写先落定：切点是从**落盘的那份日志**算的，活会话的批量窗口里还压着事件时算出来会偏。
    await this.persistence.flush();
    const log = await store.load(sessionId);
    const eventSeq =
      "eventSeq" in target
        ? target.eventSeq
        : seqOfMessage(log.events, target.retractedUserMessageId);
    const cut = cutOf(log.events, eventSeq);
    const retracted = retractedOf(log.events, eventSeq);
    // 重放的内容投不回 wire（带附件）时**一行都不动**：这条判据必须跑在截断之前。
    if (replay && retracted !== undefined) assertReplayable(retracted.content);
    const outcome = await store.rewindSession(sessionId, cut.atSeq);
    const suffixLength = await store.appendSuffix(sessionId, outcome.keptLength, cut.suffix);
    return { ...outcome, suffixLength, ...(retracted === undefined ? {} : { retracted }) };
  }

  /**
   * 停这个会话的 agent：**先停再截**（不是「有人在跑就拒」）。
   *
   * 停不干净（取消失败 / 迟迟不 idle）就让它抛：写口据此回 `SESSION_REWIND_LIVE`（稍后再试），
   * 而不是在被截掉的日志上继续跑旧 turn。
   * @param sessionId - 会话。
   */
  private async stopAgent(sessionId: string): Promise<void> {
    const agent = this.agents?.get(sessionId);
    if (agent === undefined) return;
    agent.cancel?.({ kind: "user" }, { keepInbox: true });
    await agent.whenIdle();
  }
}

// 这次调用是哪个形态：`atSeq` 是裸截断，`eventSeq` 是「撤回这条消息」（切点由宿主从日志算）。
// 恰好给一个已由契约的 body schema 与载体的严格解析判过（给多 / 给少都是 400）。
type EditTarget =
  | { readonly atSeq: number }
  | { readonly eventSeq: number }
  | { readonly retractedUserMessageId: string };

function targetOf(body: SessionRewindBody): EditTarget {
  if (body.atSeq !== undefined) return { atSeq: body.atSeq };
  if (body.eventSeq !== undefined) return { eventSeq: body.eventSeq };
  if (body.retractedUserMessageId !== undefined) {
    return { retractedUserMessageId: body.retractedUserMessageId };
  }
  // 载体的 schema 已经要求恰好给一个：走到这里是契约与解析漂了，明说而不是猜一个切点。
  throw new SessionBadRequest(
    "VALIDATION_FAILED",
    "rewind 要 atSeq（裸截断）/ eventSeq（撤回这条消息）/ retractedUserMessageId（按消息身份撤回）恰好给一个",
  );
}

// 被撤回那条消息的内容：动作只带消息身份，界面手里没有内容，重放与回填都要的这一份由这里交出去。
// 目标不是 `user/message`（`turn/start` / 入队输入当锚点）时没有消息可回填，返回 `undefined`。
function retractedOf(
  events: readonly SessionEvent[],
  eventSeq: number,
): { readonly text: string; readonly content: readonly unknown[] } | undefined {
  const target = events.find((event) => event.seq === eventSeq);
  // 轮首退化（目标不是消息）：内容取这一轮已提交的输入（`agent/inbox/spliced` 的插入项）。
  if (target === undefined || target.type !== "user/message")
    return pendingInputOf(events, eventSeq);
  const content: readonly unknown[] = target.data.content;
  const text = content
    .filter((block): block is { readonly type: "text"; readonly text: string } => {
      return (
        typeof block === "object" &&
        block !== null &&
        Reflect.get(block, "type") === "text" &&
        typeof Reflect.get(block, "text") === "string"
      );
    })
    .map((block) => block.text)
    .join("\n\n");
  return { text, content };
}

// 重放的内容投不投得回 wire：投不回就抛域码，一行日志都不动（调用点在截断之前）。
//
// 判据只有一处（`toPromptParts`）：浏览器半投递时走同一份映射。带附件时它必抛——日志里的附件是引用，
// 而 `prompt` 只收 base64 图片或上传回执。
function assertReplayable(content: readonly unknown[]): void {
  // 逐块走一遍映射只为触发它的判据：返回值（要交的 prompt 内容）在宿主这一侧用不上，投递在浏览器半。
  toPromptParts(content);
}

// 消息身份 → 它自己那条事件的 seq。只认 `user/message`。
//
// **消息没落盘时退回本轮轮首**：上游界面把「已经提交、但这一轮在 step 之前就结束了」的输入也渲染成用户消息
// （工作目录不存在这类准入失败就是这样），那条输入只在 `agent/inbox/spliced` 里，日志里没有它的 `user/message`，
// 按身份当然找不到。这时撤的其实是**这一轮的输入**：切点按轮首算（那条 inbox 事件因此落在重放区间里被丢掉），
// 重放内容从 inbox 的插入项里取（见 `pendingInputOf`）。
function seqOfMessage(events: readonly SessionEvent[], messageId: string): number {
  const found = events.find(
    (event) => event.type === "user/message" && String(event.data.id) === messageId,
  );
  if (found !== undefined) return found.seq;
  const pending = pendingTurnOf(events);
  if (pending !== undefined) return pending;
  throw new SessionStoreError(
    "SESSION_EDIT_TARGET_NOT_FOUND",
    "message " +
      messageId +
      " is not in this session's log, and no turn is waiting to start a step",
  );
}

// 这一轮「输入已提交、还没进 step」的轮首：最近一个 `turn/start`，它之后没有 `step/start`。
// 失败的轮（准入失败）就是这个形状；正常轮次走不到这里。
function pendingTurnOf(events: readonly SessionEvent[]): number | undefined {
  const last = events.filter((event) => event.type === "turn/start").at(-1);
  if (last === undefined) return undefined;
  const stepped = events.some((event) => event.seq > last.seq && event.type === "step/start");
  return stepped ? undefined : last.seq;
}

// 这一轮已提交输入的**内容**（`agent/inbox/spliced` 的插入项，取最后一条非空插入）。
// 用于「消息没落盘」时的回填与重放：界面手里没有内容，日志里只有这一份。
function pendingInputOf(
  events: readonly SessionEvent[],
  turnStart: number,
): { readonly text: string; readonly content: readonly unknown[] } | undefined {
  const nextEnd = events.find((event) => event.seq > turnStart && event.type === "turn/end");
  let found: readonly unknown[] | undefined;
  for (const event of events) {
    if (nextEnd !== undefined && event.seq >= nextEnd.seq) break;
    if (event.type !== "agent/inbox/spliced") continue;
    const inserted = Reflect.get(event.data, "inserted");
    if (!Array.isArray(inserted)) continue;
    for (const item of inserted) {
      const content =
        typeof item === "object" && item !== null ? Reflect.get(item, "content") : undefined;
      if (Array.isArray(content) && content.length > 0) found = content;
    }
  }
  if (found === undefined) return undefined;
  const texts = found
    .map((block) =>
      typeof block === "object" && block !== null && typeof Reflect.get(block, "text") === "string"
        ? String(Reflect.get(block, "text"))
        : "",
    )
    .filter((value) => value !== "");
  return { text: texts.join("\n\n"), content: found };
}

// 一份日志打成单文件 zip：导出件的形状与导入通道读的 artifact 名一致。
async function zipSingleFile(name: string, content: string): Promise<Uint8Array> {
  const { zip, strToU8 } = await import("fflate");
  return await new Promise<Uint8Array>((resolve, reject) => {
    zip({ [name]: strToU8(content) }, (error, data) => {
      if (error === null) resolve(data);
      else reject(error);
    });
  });
}
