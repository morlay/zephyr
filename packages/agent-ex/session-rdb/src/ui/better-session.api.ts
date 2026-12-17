// better-session 的浏览器调用面：把 REST 契约（`/api/better-session/v1`）的十六条操作接成一条 `apiClient`。
//
// 它是一条**行**（不是纯函数）：baseURL 取自 `ClientConnection` 的当前世代（浏览器里就是页面 origin；
// 空串时 `/api/...` 是相对 URL，同源可用），fetch 可被用例替换（`BetterSessionApi#fetch`）。
// 页面状态、缓存与刷新策略不在这里：那是 `SessionEditorStore` / `ConversationManagerController` 的事。
import { inject, Injectable } from "@morlay/zephyr";
import {
  apiClient,
  type ApiClient,
  type ApiClientCallOptions,
  type ApiResult,
} from "@morlay/zephyr-app/api";
import { ClientConnection } from "@morlay/zephyr-app/contract";
import {
  BetterSessionEndpoint,
  type MaintenanceJobRequest,
  type SessionBulkDeleteRequest,
  type SessionBulkDeleteValue,
  type SessionCancelValue,
  type SessionDeleteValue,
  type SessionExportManyRequest,
  type SessionExportManyValue,
  type SessionExportValue,
  type SessionImportManyRequest,
  type SessionImportManyValue,
  type SessionImportRequest,
  type SessionImportValue,
  type SessionLocateQuery,
  type SessionLocateValue,
  type SessionOrganizeStatusValue,
  type SessionOrganizeValue,
  type SessionRepairBody,
  type SessionRepairValue,
  type SessionRewindBody,
  type SessionRewindValue,
  type SessionRowsRequest,
  type SessionRowsValue,
  type SessionUsageRequest,
  type SessionUsageValue,
  type SessionLibraryStatusValue,
} from "@morlay/session-rdb/endpoint";
import type { ConsistencyReport } from "@morlay/session-rdb/contract";

@Injectable()
export class BetterSessionApi {
  /** 注入的 fetch（用例替换成假实现；缺省走 `globalThis.fetch`）。第一次调用之后不再生效。 */
  fetch: typeof globalThis.fetch | undefined;

  private readonly connection = inject(ClientConnection);

  private client: ApiClient<BetterSessionEndpoint> | undefined;

  /** 会话行列表（`GET /sessions`）。 */
  listSessions(
    params: SessionRowsRequest,
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionRowsValue>> {
    return this.operations().listSessions(params, options);
  }

  /** 删除一个会话（`DELETE /sessions/{sessionId}`）。 */
  deleteSession(
    params: { sessionId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionDeleteValue>> {
    return this.operations().deleteSession(params, options);
  }

  /** 批量删除（`DELETE /sessions?sessionIds=…`）。 */
  bulkDeleteSessions(
    params: SessionBulkDeleteRequest,
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionBulkDeleteValue>> {
    return this.operations().bulkDeleteSessions(params, options);
  }

  /** 就地截断 / 撤回 / 恢复（`POST /sessions/{sessionId}/rewind`）。 */
  rewindSession(
    params: { sessionId: string; body: SessionRewindBody },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionRewindValue>> {
    return this.operations().rewindSession(params, options);
  }

  /** 修复一个坏会话（`POST /sessions/{sessionId}/repairs`）。 */
  repairSession(
    params: { sessionId: string; body: SessionRepairBody },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionRepairValue>> {
    return this.operations().repairSession(params, options);
  }

  /** 事件定位（`GET /sessions/{sessionId}/events`）。 */
  locateSessionEvents(
    params: SessionLocateQuery & { sessionId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionLocateValue>> {
    return this.operations().locateSessionEvents(params, options);
  }

  /** 导出一个会话（`GET /sessions/{sessionId}/export`）。 */
  exportSession(
    params: { sessionId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionExportValue>> {
    return this.operations().exportSession(params, options);
  }

  /** 批量导出（`POST /session-exports`）。 */
  exportSessions(
    params: { body: SessionExportManyRequest },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionExportManyValue>> {
    return this.operations().exportSessions(params, options);
  }

  /** 导入一个会话（`POST /session-imports`，201 + `Location`）。 */
  createSessionImport(
    params: { body: SessionImportRequest },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionImportValue>> {
    return this.operations().createSessionImport(params, options);
  }

  /** 批量导入（`POST /session-imports/batch`）。 */
  createSessionImportsBatch(
    params: { body: SessionImportManyRequest },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionImportManyValue>> {
    return this.operations().createSessionImportsBatch(params, options);
  }

  /** 提交维护作业（`POST /maintenance-jobs`，202 + `Location`）。 */
  createMaintenanceJob(
    params: { body: MaintenanceJobRequest },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionOrganizeValue>> {
    return this.operations().createMaintenanceJob(params, options);
  }

  /** 维护作业的状态（`GET /maintenance-jobs/{jobId}`）。 */
  getMaintenanceJob(
    params: { jobId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionOrganizeStatusValue>> {
    return this.operations().getMaintenanceJob(params, options);
  }

  /** 取消一条作业（`POST /jobs/{jobId}/cancel`）。 */
  cancelJob(
    params: { jobId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionCancelValue>> {
    return this.operations().cancelJob(params, options);
  }

  /** 库层面的状态（`GET /library`）。 */
  getLibraryStatus(options?: ApiClientCallOptions): Promise<ApiResult<SessionLibraryStatusValue>> {
    return this.operations().getLibraryStatus({}, options);
  }

  /** 一致性体检（`GET /consistency`）。 */
  getConsistency(options?: ApiClientCallOptions): Promise<ApiResult<ConsistencyReport>> {
    return this.operations().getConsistency({}, options);
  }

  /** 用量统计（`GET /usage?range=…`）。 */
  getUsage(
    params: SessionUsageRequest,
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionUsageValue>> {
    return this.operations().getUsage(params, options);
  }

  // 第一次调用才建：baseURL 是连接世代的事实，fetch 允许用例在调用前替换。
  private operations(): ApiClient<BetterSessionEndpoint> {
    this.client ??= apiClient(BetterSessionEndpoint, {
      baseURL: this.connection.generation.getSnapshot().host.home,
      ...(this.fetch === undefined ? {} : { fetch: this.fetch }),
    });
    return this.client;
  }
}
