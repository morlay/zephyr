// notifications 的浏览器调用面：把 REST 契约（`/api/notifications/v1`）的六个操作接成一条 `apiClient`。
//
// 它是一条**行**（不是纯函数）：baseURL 取自 `ClientConnection` 的当前世代（浏览器里就是页面 origin；
// 空串时 `/api/...` 是相对 URL，同源可用），fetch 可被用例替换（`NotificationsApi#fetch`）。
// 缓存与失效策略不在这里：那是 `NotificationsStore`。
import { inject, Injectable } from "@morlay/zephyr";
import {
  apiClient,
  type ApiClient,
  type ApiClientCallOptions,
  type ApiResult,
} from "@morlay/zephyr-app/api";
import { ClientConnection } from "@morlay/zephyr-app/contract";
import { NotificationsEndpoint } from "@morlay/notifications/endpoint";
import type {
  ApprovalDecisionBody,
  NotificationAnswerBody,
  NotificationItem,
  NotificationsListValue,
} from "@morlay/notifications/endpoint";

@Injectable()
export class NotificationsApi {
  /** 注入的 fetch（用例替换成假实现；缺省走 `globalThis.fetch`）。第一次调用之后不再生效。 */
  fetch: typeof globalThis.fetch | undefined;

  private readonly connection = inject(ClientConnection);

  private client: ApiClient<NotificationsEndpoint> | undefined;

  /** 通知条目列表（`GET /items`）。 */
  list(options?: ApiClientCallOptions): Promise<ApiResult<NotificationsListValue>> {
    return this.operations().list({}, options);
  }

  /** 回答一条提问通知（`POST /items/{itemId}/answer`）。 */
  answer(
    params: { itemId: string; body: NotificationAnswerBody },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<NotificationItem>> {
    return this.operations().answer(params, options);
  }

  /** 忽略一条提问通知（`POST /items/{itemId}/ignore`）。 */
  ignore(
    params: { itemId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<NotificationItem>> {
    return this.operations().ignore(params, options);
  }

  /** 关闭一条提问通知（`POST /items/{itemId}/close`）。 */
  close(
    params: { itemId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<NotificationItem>> {
    return this.operations().close(params, options);
  }

  /** 标记一条通知已读（`POST /items/{itemId}/read`）。 */
  read(
    params: { itemId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<NotificationItem>> {
    return this.operations().read(params, options);
  }

  /** 决定一条挂起的审批（`POST /items/{itemId}/decide`）。 */
  decide(
    params: { itemId: string; body: ApprovalDecisionBody },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<void>> {
    return this.operations().decide(params, options);
  }

  // 第一次调用才建：baseURL 是连接世代的事实，fetch 允许用例在调用前替换。
  private operations(): ApiClient<NotificationsEndpoint> {
    this.client ??= apiClient(NotificationsEndpoint, {
      baseURL: this.connection.generation.getSnapshot().host.home,
      ...(this.fetch === undefined ? {} : { fetch: this.fetch }),
    });
    return this.client;
  }
}
