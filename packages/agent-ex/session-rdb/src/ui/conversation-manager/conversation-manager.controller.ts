// 对话管理页的动作面：页面只见数据与回调，wire 与下载细节收在这里。
//
// 列表 / 删除 / 导入 / 导出 / 用量 / 数据整理走 REST 面 `/api/better-session/v1`（经 `BetterSessionApi`）；
// 归档与取消归档不重复提供，仍归 `uiWorkspace`（它的 __h 是归档状态的 owner）。
//
// 体检**不在这里**：它只报不修，没有前因就没有人读（`GET /consistency` 仍是端点）。
// 数据整理**在这里**：它是「库变慢 / 库变大」时用户能自己按的那一下（回收孤儿、重算统计、跑离线迁移、收缩库），
// 代价是停掉运行中的 agent，所以页面给入口、先确认、可取消。
import { inject, Injectable } from "@morlay/zephyr";
import { ResponseError, type ApiResult } from "@morlay/zephyr-app/api";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import type {
  SessionBulkDeleteValue,
  SessionExportManyValue,
  SessionImportManyValue,
  SessionRowsItem,
  SessionRowsRequest,
  SessionRowsSearchStage,
  SessionUsageRange,
  SessionUsageValue,
} from "@morlay/session-rdb/endpoint";
import { BetterSessionApi } from "../better-session.api.ts";
import {
  bulkDeleteValueOf,
  exportManyValueOf,
  exportValueOf,
  importManyValueOf,
  importValueOf,
  libraryStatusOf,
  organizeJobOf,
  organizeStatusOf,
  type LibraryStatus,
  type OrganizeReport,
  type OrganizeStatus,
  recordView,
  rowsItemsOf,
  usageValueOf,
} from "../shape.ts";

// 一行会话（页面用的视图形状）：标题已兜底、工作区已摊平。
export interface ConversationManagerRow {
  readonly sessionId: string;
  readonly title: string;
  readonly origin: string | null;
  readonly updatedAt: number;
  readonly archived: boolean;
  readonly workspace: string | null;
}

export interface ConversationManagerRowsPage {
  readonly items: readonly SessionRowsItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  // 搜索实际走的段（宿主回报）：前缀没命中才退全文，页面据此标注。
  readonly searchStage?: SessionRowsSearchStage | undefined;
}

// 整理作业的轮询间隔（毫秒）：阶段粒度是「迁移 / 回收 / 统计 / VACUUM」，一秒一次够用又不吵。
const ORGANIZE_POLL_MS = 1000;

// 等一会（可被 signal 打断）：`setTimeout` 的 promise 版，取消时立刻拒绝。
async function delay(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted === true) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// 整理作业的选项：`signal` 取消（翻成 `POST /jobs/{jobId}/cancel`），`onStage` 把阶段回报给页面。
export interface ConversationOrganizeOptions extends ConversationCancelOptions {
  readonly onStage?: (status: OrganizeStatus) => void;
}

// 导入的阶段：读文件（浏览器侧编码成 base64）→ 写会话（宿主侧新建会话）。
// 页面按阶段给提示；取消走 `POST /jobs/{jobId}/cancel`（见 {@link ConversationImportOptions.signal}）。
export type ConversationImportStage = "reading" | "committing";

// 作业身份的前缀与序号：wire 上的 `jobId` 由**调用方**给（宿主不铸 id），页面这一侧保证唯一即可。
// 导入与整理各自带前缀，便于宿主日志里分辨是哪一类长任务。
let jobSeq = 0;

function nextJobId(prefix: string): string {
  jobSeq += 1;
  return prefix + "-" + String(jobSeq);
}

// 导入只有一个意思：**新建**一个会话。端点请求里的 `sessionId`（整段覆盖已有会话）
// 是运维能力，页面不给入口。
export interface ConversationImportOptions {
  // 阶段变化时回调，页面据此换提示文案。
  readonly onStage?: (stage: ConversationImportStage) => void;
  // 取消信号：abort 时这里替它发一次 `POST /jobs/{jobId}/cancel`（作业身份在这一层铸，页面不认识 wire）。
  readonly signal?: AbortSignal;
}

// 可取消的动作的选项：页面给信号，这一层把它翻成 `POST /jobs/{jobId}/cancel`。
export interface ConversationCancelOptions {
  readonly signal?: AbortSignal;
}

// 页面从注入面拿到的动作（属性语法：页面解构后直接调用，不绑 this）。
export interface ConversationManagerFace {
  listRows: (query?: SessionRowsRequest) => Promise<ConversationManagerRowsPage>;
  archive: (sessionId: string) => Promise<void>;
  unarchive: (sessionId: string) => Promise<void>;
  remove: (sessionId: string) => Promise<void>;
  bulkDelete: (sessionIds: readonly string[]) => Promise<SessionBulkDeleteValue>;
  exportZip: (sessionId: string) => Promise<void>;
  // 按当前筛选结果批量导出：命中集逐页收全，再逐条落成下载。
  exportFiltered: (query?: SessionRowsRequest) => Promise<SessionExportManyValue>;
  importZip: (file: File, options?: ConversationImportOptions) => Promise<string>;
  // 批量导入：多选 zip 一次请求（`POST /session-imports/batch`），逐条结果交回页面聚合。
  importMany: (
    files: readonly File[],
    options?: ConversationCancelOptions,
  ) => Promise<SessionImportManyValue>;
  loadUsage: (range: SessionUsageRange) => Promise<SessionUsageValue>;
  // 数据整理：提交作业 → 轮询进度 → 交回报告（页面据此写一句话）。
  organize: (options?: ConversationOrganizeOptions) => Promise<OrganizeReport>;
  // 压缩数据库（独立动作）：同样提交作业 + 轮询，交回回收量。
  vacuum: (options?: ConversationOrganizeOptions) => Promise<OrganizeReport>;
  // 库层面的状态：banner 与压缩入口都按它判（读不到时给 undefined）。
  libraryStatus: () => Promise<LibraryStatus | undefined>;
}

// 带宿主错误码的失败：页面据此选本地化文案。
export class ConversationManagerRequestError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
  ) {
    super(message);
    this.name = "ConversationManagerRequestError";
  }
}

// 一次调用的失败折成带域码的错误：`apiClient` 非 2xx 抛 `ResponseError`（统一错误体在 `.body` 上）。
// 域码取错误链的第一条（宿主把 `SessionStoreFailure` 原样放在那里），没有就保留原文案、码为 undefined。
function requestFailureOf(error: unknown): ConversationManagerRequestError | undefined {
  if (!(error instanceof ResponseError)) return undefined;
  const descriptor = error.errors[0];
  return new ConversationManagerRequestError(
    descriptor?.message ?? error.message,
    descriptor?.code,
  );
}

// 校验器判不过就是「响应不可用」：不把半份数据交给页面。
function unusable(what: string): never {
  throw new ConversationManagerRequestError(`${what}响应不可用`, undefined);
}

// 会话列表的一页：行与分页四格都要真（行逐条判，不合格整页不算）。
function rowsPageOf(value: unknown): ConversationManagerRowsPage {
  const record = recordView(value);
  if (record === undefined) return unusable("会话列表");
  const items = rowsItemsOf(record["items"]);
  const total = record["total"];
  const page = record["page"];
  const pageSize = record["pageSize"];
  if (items === undefined || typeof total !== "number") return unusable("会话列表");
  if (typeof page !== "number" || typeof pageSize !== "number") return unusable("会话列表");
  const stage = record["searchStage"];
  if (stage !== undefined && stage !== "prefix" && stage !== "contains" && stage !== "none") {
    return unusable("会话列表");
  }
  return { items, total, page, pageSize, ...(stage === undefined ? {} : { searchStage: stage }) };
}

// 批量导出时收 id 的一页大小：与端点的 pageSize 上限同一个数。
const EXPORT_PAGE_SIZE = 200;

// 选中的 zip 读成 base64：remote 只走 JSON，二进制要自己编码。
async function zipBase64(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    // 用事件面而不是 `onload` / `onerror` 两个属性：一次性监听器读完自己摘掉，不留在 reader 上。
    reader.addEventListener("load", () => {
      resolve(typeof reader.result === "string" ? reader.result : "");
    });
    reader.addEventListener("error", () => {
      reject(reader.error ?? new Error("failed to read the selected file"));
    });
    reader.readAsDataURL(file);
  });
  const comma = dataUrl.indexOf(",");
  return comma < 0 ? dataUrl : dataUrl.slice(comma + 1);
}

// base64 → blob：导出的 zip 从这里进浏览器下载。
function zipBlob(base64: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: "application/zip" });
}

// 浏览器下载：blob URL + 一次性 anchor；URL 在下一轮事件循环回收。
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

@Injectable()
export class ConversationManagerController {
  private readonly api = inject(BetterSessionApi);

  private readonly workspace = inject(UiWorkspace);

  private readonly sessions = inject(SessionController);

  readonly face: ConversationManagerFace = {
    listRows: (query) => this.listRows(query ?? {}),
    archive: async (sessionId) => {
      await this.delegate(() => this.workspace.archiveSession(SessionId(sessionId)));
    },
    unarchive: async (sessionId) => {
      await this.delegate(() => this.workspace.unarchiveSession(SessionId(sessionId)));
    },
    remove: (sessionId) => this.remove(sessionId),
    bulkDelete: (sessionIds) => this.bulkDelete(sessionIds),
    exportZip: (sessionId) => this.exportZip(sessionId),
    exportFiltered: (query) => this.exportFiltered(query ?? {}),
    importZip: (file, options) => this.importZip(file, options),
    importMany: (files, options) => this.importMany(files, options),
    loadUsage: (range) => this.loadUsage(range),
    organize: (options) => this.organize(options),
    vacuum: (options) => this.vacuum(options),
    libraryStatus: () => this.libraryStatus(),
  };

  // 一次 wire 调用：成功取响应体（各动作再用 `ui/shape.ts` 的校验器按自己的类型收窄），失败折成带域码的错误。
  private async call<T>(run: () => Promise<ApiResult<T>>): Promise<T> {
    try {
      return (await run()).body;
    } catch (error: unknown) {
      throw requestFailureOf(error) ?? error;
    }
  }

  private async listRows(query: SessionRowsRequest): Promise<ConversationManagerRowsPage> {
    return rowsPageOf(await this.call(() => this.api.listSessions(query)));
  }

  private async remove(sessionId: string): Promise<void> {
    await this.call(() => this.api.deleteSession({ sessionId }));
    await this.refresh();
  }

  // 批量删除：整批一次请求，结果逐条交回（失败的项带码）；动作成功后重拉列表。
  private async bulkDelete(sessionIds: readonly string[]): Promise<SessionBulkDeleteValue> {
    const value = bulkDeleteValueOf(
      await this.call(() => this.api.bulkDeleteSessions({ sessionIds })),
    );
    if (value === undefined) return unusable("批量删除");
    await this.refresh();
    return value;
  }

  private async exportZip(sessionId: string): Promise<void> {
    const value = exportValueOf(await this.call(() => this.api.exportSession({ sessionId })));
    if (value === undefined) unusable("会话导出");
    downloadBlob(zipBlob(value.zip), value.filename);
  }

  // 批量导出：先按筛选把命中集的 id 收全（列表一页一页翻），再一次性交给宿主逐条导出。
  private async exportFiltered(query: SessionRowsRequest): Promise<SessionExportManyValue> {
    const sessionIds = await this.filteredIds(query);
    if (sessionIds.length === 0) return { items: [] };
    const value = exportManyValueOf(
      await this.call(() => this.api.exportSessions({ body: { sessionIds } })),
    );
    if (value === undefined) return unusable("批量导出");
    for (const item of value.items) {
      // 失败条只有码：页面按整批提示聚合成一句话，不逐条弹。
      if (!item.ok || item.zip === undefined || item.filename === undefined) continue;
      downloadBlob(zipBlob(item.zip), item.filename);
    }
    return value;
  }

  // 命中集的 id：端点的每页上限是 200，筛选结果可能不止一页。
  private async filteredIds(query: SessionRowsRequest): Promise<string[]> {
    const ids: string[] = [];
    for (let page = 1; ; page += 1) {
      const value = rowsPageOf(
        await this.call(() =>
          this.api.listSessions({ ...query, page, pageSize: EXPORT_PAGE_SIZE }),
        ),
      );
      for (const item of value.items) ids.push(item.sessionId);
      if (value.items.length === 0 || ids.length >= value.total) return ids;
    }
  }

  // 归档委托 workspace 域：它的失败面是自己的域码（`rpcError.code`），折成我们这一层的可读原因。
  // 只映射语义重合的那一条（未知会话 = 会话不存在）；其余码保留原文，不硬翻译跨域的词。
  private async delegate(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error: unknown) {
      // 跨域错误的失败面（`rpcError`）是 wire 上的 JSON：按记录读两格，不声明一个形状再断言。
      const rpc = recordView(recordView(error)?.["rpcError"]);
      const code = rpc?.["code"];
      if (code === "session/not-found") {
        const message = rpc?.["message"];
        throw new ConversationManagerRequestError(
          typeof message === "string" ? message : "session not found",
          "SESSION_NOT_FOUND",
        );
      }
      throw error;
    }
  }

  // 取消一条作业：中断只有这一条通道，所以它自己失败不该盖住主动作的结论。
  private cancelJob(jobId: string): void {
    void this.api.cancelJob({ jobId }).catch(() => undefined);
  }

  // 批量导入：一次请求带上全部包（wire 只走 JSON，逐条 base64），结果逐条交回页面聚合。
  // 取消在宿主侧逐条之间生效：已落成的那些留着（它们在列表里），其余一个都不动。
  private async importMany(
    files: readonly File[],
    options: ConversationCancelOptions = {},
  ): Promise<SessionImportManyValue> {
    const jobId = nextJobId("conversation-import");
    const abort = (): void => {
      this.cancelJob(jobId);
    };
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted === true) abort();
    try {
      const zips = await Promise.all(files.map((file) => zipBase64(file)));
      const value = importManyValueOf(
        await this.call(() => this.api.createSessionImportsBatch({ body: { zips, jobId } })),
      );
      if (value === undefined) return unusable("批量导入");
      await this.refresh();
      return value;
    } finally {
      options.signal?.removeEventListener("abort", abort);
    }
  }

  // 导入只有新建一条路：请求里不带 `sessionId`（整段覆盖是端点的能力，页面不给入口）。
  //
  // 取消：页面给一个 `AbortSignal`，这里把它翻成一次 `POST /jobs/{jobId}/cancel`（宿主据此在起手前退出）。
  private async importZip(file: File, options: ConversationImportOptions = {}): Promise<string> {
    const jobId = nextJobId("conversation-import");
    const abort = (): void => {
      this.cancelJob(jobId);
    };
    options.signal?.addEventListener("abort", abort, { once: true });
    // 取消可能比请求先到（用户点得比 FileReader 快）：那就别发这一枪。
    if (options.signal?.aborted === true) abort();
    try {
      options.onStage?.("reading");
      const zip = await zipBase64(file);
      options.onStage?.("committing");
      const value = importValueOf(
        await this.call(() => this.api.createSessionImport({ body: { zip, jobId } })),
      );
      if (value === undefined) return unusable("会话导入");
      await this.refresh();
      return value.sessionId;
    } finally {
      options.signal?.removeEventListener("abort", abort);
    }
  }

  // 数据整理：作业身份在这一层铸（页面不认识 wire），取消翻成一次 `POST /jobs/{jobId}/cancel`。
  // 宿主那边取消点是「停 agent 之前」与存储层的破坏性动作之前——取消即「一行没动」。
  private async organize(options: ConversationOrganizeOptions = {}): Promise<OrganizeReport> {
    const jobId = nextJobId("conversation-organize");
    const abort = (): void => {
      this.cancelJob(jobId);
    };
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted === true) abort();
    try {
      // 提交只回作业身份（6 GB 库上整理是十几分钟）：进度靠轮询，页面据此显示阶段与已用时。
      const submitted = organizeJobOf(
        await this.call(() =>
          this.api.createMaintenanceJob({ body: { kind: "organize", jobId } }),
        ),
      );
      if (submitted === undefined) return unusable("数据整理");
      const report = await this.awaitOrganize(submitted.jobId, options);
      await this.refresh();
      return report;
    } finally {
      options.signal?.removeEventListener("abort", abort);
    }
  }

  // 轮询一次状态（1 秒一次）：阶段变化就回报给页面，完成交回报告，失败按域码抛。
  private async awaitOrganize(
    jobId: string,
    options: ConversationOrganizeOptions,
  ): Promise<OrganizeReport> {
    for (;;) {
      if (options.signal?.aborted === true)
        throw new ConversationManagerRequestError(
          "organize cancelled",
          "SESSION_ORGANIZE_CANCELLED",
        );
      const status = organizeStatusOf(
        await this.call(() => this.api.getMaintenanceJob({ jobId })),
      );
      if (status === undefined) return unusable("数据整理");
      options.onStage?.(status);
      if (status.done) {
        if (status.code !== undefined) {
          throw new ConversationManagerRequestError(status.code, status.code);
        }
        if (status.report === undefined) return unusable("数据整理");
        return status.report;
      }
      await delay(ORGANIZE_POLL_MS, options.signal);
    }
  }

  // 压缩数据库：与整理同一套作业面（提交 → 轮询 → 报告），只是作业的 `kind` 是 `vacuum`。
  private async vacuum(options: ConversationOrganizeOptions = {}): Promise<OrganizeReport> {
    const jobId = nextJobId("conversation-vacuum");
    const abort = (): void => {
      this.cancelJob(jobId);
    };
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted === true) abort();
    try {
      const submitted = organizeJobOf(
        await this.call(() =>
          this.api.createMaintenanceJob({ body: { kind: "vacuum", jobId } }),
        ),
      );
      if (submitted === undefined) return unusable("压缩数据库");
      return await this.awaitOrganize(submitted.jobId, options);
    } finally {
      options.signal?.removeEventListener("abort", abort);
    }
  }

  // 库层面的状态：读不到（老宿主 / 形状不对）就返回 undefined，页面据此不显示 banner。
  private async libraryStatus(): Promise<LibraryStatus | undefined> {
    return libraryStatusOf(await this.call(() => this.api.getLibraryStatus()));
  }

  private async loadUsage(range: SessionUsageRange): Promise<SessionUsageValue> {
    const value = usageValueOf(await this.call(() => this.api.getUsage({ range })));
    if (value === undefined) return unusable("用量统计");
    return value;
  }

  // 归档状态与标题都可能变：管理动作成功即重拉列表。刷新入口在运行时可能缺席，有就调、没有就跳过。
  private async refresh(): Promise<void> {
    await this.sessions.refresh();
  }
}
