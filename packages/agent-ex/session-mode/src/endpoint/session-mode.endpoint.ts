// `session-mode` 组的 REST 契约：基路径 `/api/session-mode/v1`，十个操作按资源（模式 / 会话生效态 / 候选项）建模。
//
// 两端共用同一份声明：宿主侧实现它（`server/session-mode.endpoint.ts`，`onInit` 里 `ApiRouter.attach`），
// 浏览器侧按它消费（`ui/session-mode.api.ts` 的 `apiClient(SessionModeEndpoint, ...)`）。
// 契约面（`/contract`）而不是浏览器半那个桶（`/ui`）：端点面属宿主半，引 `/ui` 会把上游 client UI 行
// 与它们的 CSS 一路拖进宿主进程。
import {
  ApiGroup,
  ApiRoute,
  BadRequest,
  Conflict,
  Content,
  HeaderDecl,
  Param,
  type ApiResult,
} from "@morlay/zephyr-app/api";
import { z } from "zod";
import type { ModeConfig } from "@morlay/session-mode/contract";
import {
  ModeConfigSchema,
  ModeNotDeletable,
  ModeNotFound,
  SessionModeActiveStateSchema,
  SessionModeCatalogValueSchema,
  SessionModeCreateBodySchema,
  SessionModeCreatedSchema,
  SessionModeNotEditable,
  SessionModePatchSchema,
  SessionModeRosterSchema,
  SessionModeSelectionSchema,
  SessionNotFound,
} from "@morlay/session-mode/contract";
import type {
  SessionModeActiveState,
  SessionModeCatalogValue,
  SessionModeCreateBody,
  SessionModeCreated,
  SessionModePatch,
  SessionModeRoster,
  SessionModeSelection,
} from "@morlay/session-mode/contract";

// 会话生效态的五个读 / 写口共用的错误类：会话不在场是每个路由都可能有的。
const SESSION_NOT_FOUND = [SessionNotFound] as const;

// `session-mode` 组：模式清单 / 全局候选 / 会话生效态 / 切换 / 面板写面。
// 每个方法的 operationId 就是方法名，也是浏览器 `apiClient` 上的键。
@ApiGroup("session-mode", "v1", {
  summary: "会话模式",
  description: "模式清单、全局候选、会话生效态与面板写面（工具 / 技能 / policy 的收口）。",
})
export abstract class SessionModeEndpoint {
  // —— 模式 ——

  // 模式清单 + 默认模式。
  @ApiRoute({
    method: "GET",
    path: "/modes",
    summary: "模式清单",
    input: {},
    output: Content.Json(SessionModeRosterSchema),
  })
  async listModes(_params: {}): Promise<ApiResult<SessionModeRoster>> {
    throw new Error("GET /modes：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 以某个会话当下的生效配置另存为一个新模式（201 + `Location` + `{ id }`）。
  @ApiRoute({
    method: "POST",
    path: "/modes",
    summary: "以某会话的生效配置另存为新模式",
    input: { body: Content.Json(SessionModeCreateBodySchema) },
    output: {
      content: Content.Json(SessionModeCreatedSchema, { status: 201 }),
      headers: {
        Location: HeaderDecl(z.string(), {
          description: "新模式的位置（`/api/session-mode/v1/modes/{id}`）",
        }),
      },
    },
    errors: [SessionNotFound, BadRequest, Conflict],
  })
  async createMode(_params: {
    body: SessionModeCreateBody;
  }): Promise<ApiResult<SessionModeCreated>> {
    throw new Error("POST /modes：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 删除一个"另存为"出来的模式；返回会话回到的那个模式（不可删 → 409）。
  @ApiRoute({
    method: "DELETE",
    path: "/modes/{modeId}",
    summary: "删除另存模式（会话回落到部署默认）",
    input: { modeId: Param.Path(z.string()), sessionId: Param.Query(z.string()) },
    output: Content.Json(SessionModeSelectionSchema),
    errors: [SessionNotFound, ModeNotFound, ModeNotDeletable],
  })
  async deleteMode(_params: {
    modeId: string;
    sessionId: string;
  }): Promise<ApiResult<SessionModeSelection>> {
    throw new Error("DELETE /modes/{modeId}：契约类未实现（宿主侧要在子类里实现它）");
  }

  // —— 全局候选 ——

  // 部署里当前可见的工具名与技能名。
  @ApiRoute({
    method: "GET",
    path: "/catalog",
    summary: "全局候选（工具名 / 技能名）",
    input: {},
    output: Content.Json(SessionModeCatalogValueSchema),
  })
  async catalog(_params: {}): Promise<ApiResult<SessionModeCatalogValue>> {
    throw new Error("GET /catalog：契约类未实现（宿主侧要在子类里实现它）");
  }

  // —— 会话生效态 ——

  // 某个会话当下生效的那一份。
  @ApiRoute({
    method: "GET",
    path: "/sessions/{sessionId}/mode",
    summary: "会话生效态",
    input: { sessionId: Param.Path(z.string()) },
    output: Content.Json(SessionModeActiveStateSchema),
    errors: SESSION_NOT_FOUND,
  })
  async getActive(_params: { sessionId: string }): Promise<ApiResult<SessionModeActiveState>> {
    throw new Error("GET /sessions/{sessionId}/mode：契约类未实现（宿主侧要在子类里实现它）");
  }

  // 把一个空白会话切到某个模式（未知模式 → 404；已有 turn → 409）。
  @ApiRoute({
    method: "PUT",
    path: "/sessions/{sessionId}/mode",
    summary: "切换会话的模式",
    input: { sessionId: Param.Path(z.string()), body: Content.Json(SessionModeSelectionSchema) },
    output: Content.Json(SessionModeSelectionSchema),
    errors: [SessionNotFound, ModeNotFound, SessionModeNotEditable],
  })
  async selectMode(_params: {
    sessionId: string;
    body: SessionModeSelection;
  }): Promise<ApiResult<SessionModeSelection>> {
    throw new Error("PUT /sessions/{sessionId}/mode：契约类未实现（宿主侧要在子类里实现它）");
  }

  // —— 会话写面 ——

  // 改这个会话的字段覆盖（`null` 清字段）。
  @ApiRoute({
    method: "PATCH",
    path: "/sessions/{sessionId}/mode/overrides",
    summary: "字段级覆盖会话配置",
    input: { sessionId: Param.Path(z.string()), body: Content.Json(SessionModePatchSchema) },
    output: Content.Json(SessionModeActiveStateSchema),
    errors: SESSION_NOT_FOUND,
  })
  async patchOverrides(_params: {
    sessionId: string;
    body: SessionModePatch;
  }): Promise<ApiResult<SessionModeActiveState>> {
    throw new Error(
      "PATCH /sessions/{sessionId}/mode/overrides：契约类未实现（宿主侧要在子类里实现它）",
    );
  }

  // 一次性应用整份会话覆盖。
  @ApiRoute({
    method: "PUT",
    path: "/sessions/{sessionId}/mode/overrides",
    summary: "整份覆盖会话配置",
    input: { sessionId: Param.Path(z.string()), body: Content.Json(ModeConfigSchema) },
    output: Content.Json(SessionModeActiveStateSchema),
    errors: SESSION_NOT_FOUND,
  })
  async applyConfig(_params: {
    sessionId: string;
    body: ModeConfig;
  }): Promise<ApiResult<SessionModeActiveState>> {
    throw new Error(
      "PUT /sessions/{sessionId}/mode/overrides：契约类未实现（宿主侧要在子类里实现它）",
    );
  }

  // 把草稿写回模式配置（对新会话生效）。
  @ApiRoute({
    method: "PUT",
    path: "/sessions/{sessionId}/mode/defaults",
    summary: "把草稿写回模式默认",
    input: { sessionId: Param.Path(z.string()), body: Content.Json(ModeConfigSchema) },
    output: Content.Json(SessionModeActiveStateSchema),
    errors: SESSION_NOT_FOUND,
  })
  async saveConfig(_params: {
    sessionId: string;
    body: ModeConfig;
  }): Promise<ApiResult<SessionModeActiveState>> {
    throw new Error(
      "PUT /sessions/{sessionId}/mode/defaults：契约类未实现（宿主侧要在子类里实现它）",
    );
  }

  // 把当前会话的覆盖提升为模式默认。
  @ApiRoute({
    method: "POST",
    path: "/sessions/{sessionId}/mode/defaults",
    summary: "把当前会话覆盖提升为模式默认",
    input: { sessionId: Param.Path(z.string()) },
    output: Content.Json(SessionModeActiveStateSchema),
    errors: SESSION_NOT_FOUND,
  })
  async saveAsDefault(_params: { sessionId: string }): Promise<ApiResult<SessionModeActiveState>> {
    throw new Error(
      "POST /sessions/{sessionId}/mode/defaults：契约类未实现（宿主侧要在子类里实现它）",
    );
  }
}
