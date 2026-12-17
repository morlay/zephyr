// session-mode 的浏览器调用面：把 REST 契约（`/api/session-mode/v1`）的十个操作接成一条 `apiClient`。
//
// 它是一条**行**（不是纯函数）：baseURL 取自 `ClientConnection` 的当前世代（浏览器里就是页面 origin；
// 空串时 `/api/...` 是相对 URL，同源可用），fetch 可被用例替换（`SessionModeApi#fetch`）。
// 缓存与失效策略不在这里：那是 `SessionModeStore`。
import { inject, Injectable } from "@morlay/zephyr";
import {
  apiClient,
  type ApiClient,
  type ApiClientCallOptions,
  type ApiResult,
} from "@morlay/zephyr-app/api";
import { ClientConnection } from "@morlay/zephyr-app/contract";
import { SessionModeEndpoint } from "@morlay/session-mode/endpoint";
import type {
  ModeConfig,
  SessionModeActiveState,
  SessionModeCatalogValue,
  SessionModeCreateBody,
  SessionModeCreated,
  SessionModePatch,
  SessionModeRoster,
  SessionModeSelection,
} from "@morlay/session-mode/contract";

@Injectable()
export class SessionModeApi {
  /** 注入的 fetch（用例替换成假实现；缺省走 `globalThis.fetch`）。第一次调用之后不再生效。 */
  fetch: typeof globalThis.fetch | undefined;

  private readonly connection = inject(ClientConnection);

  private client: ApiClient<SessionModeEndpoint> | undefined;

  /** 模式清单（`GET /modes`）。 */
  listModes(options?: ApiClientCallOptions): Promise<ApiResult<SessionModeRoster>> {
    return this.operations().listModes({}, options);
  }

  /** 以某会话的生效配置另存为新模式（`POST /modes`）。 */
  createMode(
    params: { body: SessionModeCreateBody },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionModeCreated>> {
    return this.operations().createMode(params, options);
  }

  /** 删除一个另存模式（`DELETE /modes/{modeId}?sessionId=…`）。 */
  deleteMode(
    params: { modeId: string; sessionId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionModeSelection>> {
    return this.operations().deleteMode(params, options);
  }

  /** 全局候选：工具名与技能名（`GET /catalog`）。 */
  catalog(options?: ApiClientCallOptions): Promise<ApiResult<SessionModeCatalogValue>> {
    return this.operations().catalog({}, options);
  }

  /** 会话生效态（`GET /sessions/{sessionId}/mode`）。 */
  getActive(
    params: { sessionId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionModeActiveState>> {
    return this.operations().getActive(params, options);
  }

  /** 切换会话的模式（`PUT /sessions/{sessionId}/mode`）。 */
  selectMode(
    params: { sessionId: string; body: SessionModeSelection },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionModeSelection>> {
    return this.operations().selectMode(params, options);
  }

  /** 字段级覆盖（`PATCH /sessions/{sessionId}/mode/overrides`）。 */
  patchOverrides(
    params: { sessionId: string; body: SessionModePatch },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionModeActiveState>> {
    return this.operations().patchOverrides(params, options);
  }

  /** 整份覆盖会话配置（`PUT /sessions/{sessionId}/mode/overrides`）。 */
  applyConfig(
    params: { sessionId: string; body: ModeConfig },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionModeActiveState>> {
    return this.operations().applyConfig(params, options);
  }

  /** 把草稿写回模式默认（`PUT /sessions/{sessionId}/mode/defaults`）。 */
  saveConfig(
    params: { sessionId: string; body: ModeConfig },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionModeActiveState>> {
    return this.operations().saveConfig(params, options);
  }

  /** 把当前会话覆盖提升为模式默认（`POST /sessions/{sessionId}/mode/defaults`）。 */
  saveAsDefault(
    params: { sessionId: string },
    options?: ApiClientCallOptions,
  ): Promise<ApiResult<SessionModeActiveState>> {
    return this.operations().saveAsDefault(params, options);
  }

  // 第一次调用才建：baseURL 是连接世代的事实，fetch 允许用例在调用前替换。
  private operations(): ApiClient<SessionModeEndpoint> {
    this.client ??= apiClient(SessionModeEndpoint, {
      baseURL: this.connection.generation.getSnapshot().host.home,
      ...(this.fetch === undefined ? {} : { fetch: this.fetch }),
    });
    return this.client;
  }
}
