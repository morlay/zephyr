// `sidechat` 组的**宿主半**：上游 `SidechatController`（`TypertRemoteService`，cordis 服务名与 wire 组名
// 都是 `sidechat`）经 `fromCordis` 接管 —— `fork` / `archiveUnused` 两个 `@Remote` 方法就是上游那两个
// 成员，这里一行实现都不写。
//
// 浏览器半是同包 `../ui/sidechat.provide.ts`（上游 `/client` 面）：上游那个 `apply` 自己
// `$mount` 包内 `/remote` 面（`client/index.ts` → `mountSidechat`），descriptor 那一侧不归这一行；
// 这一行只负责 `sidechat/fork` 与 `sidechat/archiveUnused` **在 wire 上有人认领并且真的能跑**。
// 没有它时浏览器那两次调用必然落空（网关回 `no active Remote method exports this endpoint`）。
//
// 文件名跟着组名走（`src/endpoint/sidechat.endpoint.ts` 契约 + 本文件宿主行）。本类**不标** `@RemoteGroup`：
// 组名与方法表从契约（`SidechatEndpoint`）继承，而真正被认领的是上游实例自己 —— 它构造时就给自己挂了
// `typertRemote` 绑定，上游 gateway 的 SRC 认领扫的正是这一份（`collectSrcClaims`）。与同目录
// `session-status.endpoint.ts` 同一形态（那条也是上游 `TypertRemoteService` 经 `fromCordis` 接管）。
//
// 上游 `static inject` 的八个名字**逐个写成 `inject(<令牌>)` 字段**，再按字面键交进 `mount` 的 deps：
// 依赖声明在上游的静态面上，框架的拓扑排序读不到它（本仓踩过这条坑），字段声明是那条边唯一的可见形态。
//
// 上游那个类是该包的 **default** 导出（`src/index.ts` 只转出类型别名）：按具名 import 会拿到 `undefined`，
// 于是 `fromCordis` 会把它当成「没有上游的纯实现行」——装完什么都不报，`sidechat` 这个名字也没人发布。
import SidechatController from "@deepseek-ai/dsh-client-ui-sidechat";
import { AgentDefaultModel, Agents, SystemPrompt } from "@morlay/dsh-agent/contract";
import {
  SessionController,
  SessionProjections,
  SessionQuery,
  Sessions,
} from "@morlay/dsh-session/contract";
import { WorkspaceRegistry } from "@morlay/dsh-workspace/contract";
import { inject, Injectable, provide, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
// 兄弟面走包出口：`../endpoint/` 会让契约类在两个子出口产物里各内联一份。
import { SidechatEndpoint } from "@morlay/dsh-conversation/endpoint";

/** `sidechat` 组的宿主行：上游 `SidechatController` 经 `fromCordis` 接管。 */
@Injectable()
export class SidechatHost extends fromCordis(SidechatEndpoint, SidechatController) {
  /** agent 注册表：`fork` 用它建子会话（`agents.create`）。 */
  private readonly depAgents = inject(Agents);

  /** 会话存储：`fork` 查源会话、`session/event` 上认子会话都读它。 */
  private readonly depSessions = inject(Sessions);

  /** 投影注册表：本行注册 `sideConversations` 投影（`static inject` 里有它）。 */
  private readonly depProjections = inject(SessionProjections);

  /** 会话控制器：冷源会话要先 `resolveAgent` 才能写记录。 */
  private readonly depController = inject(SessionController);

  /** 会话查询：`observeSession` / `traceSession` 是 `fork` 与 `archiveUnused` 的入口。 */
  private readonly depQuery = inject(SessionQuery);

  /** 默认模型：子会话的 `agentOptions` 读它。 */
  private readonly depDefaultModel = inject(AgentDefaultModel);

  /** 工作区注册表：子会话 join 源会话的工作区；`archiveUnused` 读 `archivedSessionIds`。 */
  private readonly depWorkspaces = inject(WorkspaceRegistry);

  /** 系统提示词：本行注册 `sidechat:policy` 段落，并在 `system-prompt/assemble` 上撤下它。 */
  private readonly depSystemPrompt = inject(SystemPrompt);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      agents: this.depAgents,
      sessions: this.depSessions,
      sessionProjections: this.depProjections,
      sessionController: this.depController,
      sessionQuery: this.depQuery,
      agentDefaultModel: this.depDefaultModel,
      workspaceRegistry: this.depWorkspaces,
      systemPrompt: this.depSystemPrompt,
      // 不交 `agentPresets`：上游 `fork` 用 `ctx.get('agentPresets')` 读它，那几个字**不在** `static inject`
      // 里。`ctx.get` 走 cordis 的全局 store，装了那一行就读得到、没有时上游自己走「无 preset」分支 ——
      // 塞进 deps 等于把「这次装配有没有 preset」冻成装配期的判断，与上游行为不同。
    });
  }
}

/**
 * `sidechat` 组的宿主面。
 *
 * **包内自用**：只被 `provideConversationServer()` 组合，不从 `./server` 转出（装配面看不到它）。
 * @returns provider 清单。
 */
export const provideSidechat = provide([SidechatHost]);
