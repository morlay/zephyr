// `session-mode` 组的宿主实现：把 REST 契约的十个操作翻成 `SessionMode` 服务的调用，
// 并把这一组挂到 `/api` 的载体上（`ApiRouter.attach`；卸载时摘掉自己的路由）。
//
// 注册在**这一行自己**的 `onInit`：契约类的 `@ApiGroup` 只是声明，挂载点只有这里一处
// （没有 remote 组那套「声明面 + 装载入口」两处）。
// 这一行拥有的是「结果 / 失败 → `ApiResult` / `StatusError`」的翻译；wire 匹配与准入归载体与 `ConnectionDefault`。
import type { Agent } from "@morlay/dsh-agent/contract";
import { Agents } from "@morlay/dsh-agent/contract";
import { Sessions } from "@morlay/dsh-session/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import { ApiRouter, BadRequest, Conflict, ok, type ApiResult } from "@morlay/zephyr-app/api";
import { SessionMode, SessionScope } from "@morlay/session-mode/contract";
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
import {
  ModeNotDeletable,
  ModeNotFound,
  SessionModeEndpoint,
  SessionModeNotEditable,
  SessionNotFound,
} from "@morlay/session-mode/endpoint";

// 新建模式的 `Location` 头：指向这一组的模式资源（与 `POST /modes` 同一条路径口径）。
const MODES_PATH = "/api/session-mode/v1/modes/";

@Injectable()
export class SessionModeEndpointDefault extends SessionModeEndpoint implements OnInit, OnDispose {
  private readonly modes = inject(SessionMode);

  private readonly scope = inject(SessionScope);

  private readonly directory = inject(Agents);

  private readonly sessions = inject(Sessions);

  private readonly router = inject(ApiRouter);

  // 注销函数：`attach` 的返回（卸载时把这一组的路由摘掉）。
  private detach: (() => void) | undefined;

  onInit(_ctx: Context): void {
    this.detach = this.router.attach(SessionModeEndpoint, this);
  }

  onDispose(): void {
    const detach = this.detach;
    this.detach = undefined;
    if (detach !== undefined) detach();
  }

  override async listModes(_params: {}): Promise<ApiResult<SessionModeRoster>> {
    return ok(this.modes.roster());
  }

  override async createMode(params: {
    body: SessionModeCreateBody;
  }): Promise<ApiResult<SessionModeCreated>> {
    const sessionId = SessionId(params.body.sessionId);
    if (this.directory.get(sessionId) === undefined)
      throw new SessionNotFound(params.body.sessionId);
    const code = params.body.code.trim();
    if (this.hasDefinition(code)) throw new Conflict(`模式 ${code} 已存在。`);
    let id: string;
    try {
      id = await this.modes.saveAsNewMode(sessionId, code, params.body.name);
    } catch (error) {
      // 剩下的拒绝都是 code 本身不合法（空 / 字符集）：服务抛普通 Error，这里翻成 400。
      throw new BadRequest(messageOf(error));
    }
    return ok({ id }, { headers: { Location: MODES_PATH + encodeURIComponent(id) } });
  }

  override async deleteMode(params: {
    modeId: string;
    sessionId: string;
  }): Promise<ApiResult<SessionModeSelection>> {
    const sessionId = SessionId(params.sessionId);
    const session = this.sessions.get(sessionId);
    if (session === undefined || this.directory.get(sessionId) === undefined) {
      throw new SessionNotFound(params.sessionId);
    }
    this.requireDefinition(params.modeId);
    if (this.modes.modeOf(session) !== params.modeId) {
      throw new ModeNotDeletable(
        `模式 ${params.modeId} 不是会话 ${params.sessionId} 当前使用的模式，不能删除。`,
      );
    }
    const state = await this.modes.activeState(sessionId);
    if (state === undefined) throw new SessionNotFound(params.sessionId);
    if (!state.deletable) {
      throw new ModeNotDeletable(`模式 ${params.modeId} 是部署默认或内置保留模式，不能删除。`);
    }
    return ok({ mode: await this.modes.deleteMode(sessionId) });
  }

  override async catalog(_params: {}): Promise<ApiResult<SessionModeCatalogValue>> {
    const tools = new Set<string>();
    const skills = new Set<string>();
    for (const agent of this.directory.list()) {
      for (const tool of this.scope.catalogOf(this.agentOf(agent))) tools.add(tool.name);
      for (const skill of await this.scope.skillCatalog(this.agentOf(agent)))
        skills.add(skill.name);
    }
    return ok({ tools: [...tools], skills: [...skills] });
  }

  override async getActive(params: {
    sessionId: string;
  }): Promise<ApiResult<SessionModeActiveState>> {
    const state = await this.modes.activeState(SessionId(params.sessionId));
    if (state === undefined) throw new SessionNotFound(params.sessionId);
    return ok(state);
  }

  override async selectMode(params: {
    sessionId: string;
    body: SessionModeSelection;
  }): Promise<ApiResult<SessionModeSelection>> {
    const sessionId = SessionId(params.sessionId);
    const session = this.sessions.get(sessionId);
    if (session === undefined) throw new SessionNotFound(params.sessionId);
    // 可选模式就是清单里的那些（`list()` 只列 `main` 角色的）：不认识的 id 一律 404。
    if (!this.modes.list().some((row) => row.id === params.body.mode)) {
      throw new ModeNotFound(params.body.mode);
    }
    if (!this.modes.editableOf(session)) throw new SessionModeNotEditable();
    return ok({ mode: await this.modes.select(sessionId, params.body.mode) });
  }

  override async patchOverrides(params: {
    sessionId: string;
    body: SessionModePatch;
  }): Promise<ApiResult<SessionModeActiveState>> {
    const state = await this.modes.setModePatch(SessionId(params.sessionId), params.body);
    if (state === undefined) throw new SessionNotFound(params.sessionId);
    return ok(state);
  }

  override async applyConfig(params: {
    sessionId: string;
    body: ModeConfig;
  }): Promise<ApiResult<SessionModeActiveState>> {
    const state = await this.modes.applyConfig(SessionId(params.sessionId), params.body);
    if (state === undefined) throw new SessionNotFound(params.sessionId);
    return ok(state);
  }

  override async saveConfig(params: {
    sessionId: string;
    body: ModeConfig;
  }): Promise<ApiResult<SessionModeActiveState>> {
    const state = await this.modes.saveConfig(SessionId(params.sessionId), params.body);
    if (state === undefined) throw new SessionNotFound(params.sessionId);
    return ok(state);
  }

  override async saveAsDefault(params: {
    sessionId: string;
  }): Promise<ApiResult<SessionModeActiveState>> {
    const state = await this.modes.saveAsDefault(SessionId(params.sessionId));
    if (state === undefined) throw new SessionNotFound(params.sessionId);
    return ok(state);
  }

  // 目录里的条目就是 agent 本身（上游 `AgentRegistry.list()` 给实例）。
  private agentOf(agent: Agent): Agent {
    return agent;
  }

  // 未知模式 id → 404（契约方法 `definition` 对未知 id 抛普通 Error）。
  private requireDefinition(modeId: string): ModeConfig {
    try {
      return this.modes.definition(modeId);
    } catch {
      throw new ModeNotFound(modeId);
    }
  }

  // 这个 id 有没有定义（新建前的重名判据：与 `saveAsNewMode` 读的是同一张表）。
  private hasDefinition(modeId: string): boolean {
    try {
      this.modes.definition(modeId);
      return true;
    } catch {
      return false;
    }
  }
}

// 把服务抛出的普通 Error 翻成 400 的文案。
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
