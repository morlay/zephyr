// 上游 `api/session-controller` 的适配行：**会话组的全部端点都由它提供**。
//
// 为什么直接用上游：`list/create/page/follow/control/observe*/state/wait/modelCatalog/selectModel/…`
// 这些端点的语义（事件窗口、投影水位、流式帧、资源准入、错误码）全在上游那一个类里。
// 我们自写一份就等于把这些语义抄一遍，然后一条条踩它踩过的坑（这几轮已经踩过：follow 只发一帧、
// control 的投影增量没人推、`(request, signal)` 的签名分派…）。
//
// 装配约定：它的 `static inject` 是 13 个**上游服务名**，由依赖表（上游名 → 令牌）交出去，
// 不向容器发布别名（`fromCordis` 的依赖表就是"上游按名字读"的通道）。
// 上游那面的本地承载者是会话域：宿主实现类从它的宿主值面取。
// 新会话归属工作区是工作区域的语义：由 `@morlay/dsh-workspace/server` 的 `SessionWorkspaceAttach` 行
// 监听上游 `session/created` 接线，本行只做上游端点的装配、不持有归属逻辑。
import { SessionControllerPlugin } from "@morlay/dsh-session/server";
import FileReferenceServicePlugin from "@deepseek-ai/dsh-file-reference-local";
import { AgentDefaultModel, Agents, Llm } from "@morlay/dsh-agent/contract";
import { Attachments } from "@morlay/dsh-attachment/contract";
import { Fs } from "@morlay/dsh-fs/contract";
import { SessionController } from "@morlay/dsh-session/contract";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { SessionQuery } from "@morlay/dsh-session/contract";
import { Sessions } from "@morlay/dsh-session/contract";
import { FileReferencesEndpointRow } from "./file-references.endpoint.ts";
import { SessionStatusHost } from "./session-status.endpoint.ts";
import { FileUploads } from "@morlay/dsh-upload/contract";
import { WorkspaceRegistry } from "@morlay/dsh-workspace/contract";
import { WorkingDirectory } from "@morlay/dsh-agent/contract";
import { inject, Injectable, provide } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
// `Connection` 取**手写宿主面**那一份（`@morlay/zephyr-app` 包根，`provideConnection()` 装的就是它）：
// `/contract` 面里同名的是生成物（上游 client 连接面），两份是不同令牌。
import { Connection } from "@morlay/zephyr-app";
import { RemoteAccess, Typert, TypertGateway } from "@morlay/zephyr-app/contract";
import { FileReferences } from "@morlay/dsh-conversation/contract";
/**
 * 上游 `SessionController`（`session` 组的全部端点）。
 *
 * 上游 `apply` 里的 `ctx.plugin(...)`（`fileReferences` / `mediaReferences` / `skillCatalog` /
 * `archivedSessionGate`）在行 ctx 的分层下自行装载，清单不再复制它们。
 */
@Injectable()
export class ApiSessionControllerHost extends fromCordis(
  SessionController,
  SessionControllerPlugin,
  {
    // 上游名 → 令牌：派生字段名就是上游名（`this.sessions` / `this.fileUploads` …），`mount` 从派生字段算 deps。
    deps: {
      // 默认模型：新建 agent 时读它。
      agentDefaultModel: AgentDefaultModel,
      // agent 注册表：会话与 agent 一起建。
      agents: Agents,
      // 附件：prompt 里的图片块经它准入与读取。
      attachments: Attachments,
      // 上传：prompt 里引用的上传件经它解析。
      fileUploads: FileUploads,
      // 文件系统：工作区路径解析与文件读取。
      fs: Fs,
      // 模型运行时：模型目录与调用配置。
      llm: Llm,
      // 准入：**可选**（缺值的键由接缝省掉）。上游 `@Remote` 方法在分派前按资源判定；只装数据面的装配
      // （纯端点测试）没有它也能起来——准入是"加一道门"，不是这条行能否工作的前提。
      remoteAccess: inject.optional(RemoteAccess),
      // 会话存储（上游 `Sessions` 的适配实例）。
      sessions: Sessions,
      // 投影注册表：会话状态（权限档位、模型选择…）在宿主侧算。
      sessionProjections: SessionProjections,
      // 会话查询：列表、观测与轨迹。
      sessionQuery: SessionQuery,
      // 类型化 RemoteClient 注册表：上游插件的 `static inject` 里按名字读它。
      typert: Typert,
      // 类型化 RemoteClient 分发者：`typertGateway` 服务（我们自己的 discovery 实现）。
      typertGateway: TypertGateway,
      // 工作区注册表：会话按 cwd 归属工作区。
      workspaceRegistry: WorkspaceRegistry,
      // 连接面：上游没写进 `static inject`，但代码里读 `ctx.connection.fetch` / `.rpc`（上传下载的路由）。
      // 不给它，装上之后第一次用到就 `Cannot read properties of undefined (reading 'fetch')`。
      connection: Connection,
    },
  },
) {
  // 端点描述**不在这一行登记**：`@RemoteGroup` 的声明由框架装载入口（`provideRemoteGroups()` →
  // `registerRemoteGroup`）统一读，装与接线因此各一处。这一行只装上游。
}
/**
 * 上游 `LocalFileReferenceService`（`fileReferences` 服务）：`@` 引用的候选来源。
 *
 * 上游把契约（`FileReferences`，本包 `./contract` 的生成物）与本地实现分成两个包；
 * 我们**只引用实现**，候选逻辑一行不写。端点契约是 `endpoint/file-references.endpoint.ts`。
 */
@Injectable()
export class FileReferenceServiceRow extends fromCordis(
  FileReferences,
  FileReferenceServicePlugin,
  {
    deps: { fs: Fs, agents: Agents, workingDirectory: WorkingDirectory },
  },
) {}
/**
 * 上游会话端点面的装配清单。
 *
 * 三段：先装子插件要用的 `fileReferences` 服务（上游 `LocalFileReferenceService`，我们只引用实现），
 * 再装会话组的端点行，最后装 `fileReferences` 组的宿主面（自派发，见那个文件）。见债：子插件的装配口径。
 *
 * **保留为细分入口的理由**（宿主面的部分栈）：它只是端点那一半——数据面根（store / 投影 / 查询）与
 * 标题 / 交付物行都不在这里。别的包的整装用例（`dsh-skill` 的端点与引用用例、`session-rdb` 的 e2e 宿主）
 * 用 `provideSessionRemote()` + `provideSessionReference()` + 它拼出自己的宿主栈，不装上游标题那两行；
 * 应用装配面只用 `provideConversationServer()`。
 */
export const provideApiSession = provide([
  // 装配位置**这一票不动**（仍在应用根）：它内部按 `scopeOf(ctx)` 分层。按 scope 装配要连着
  // `WorkflowDirectory` 那串消费方一起量，见 `packages/agent/.agents/designs/20261118-per-agent装配的scope分派.md` 的「现状事实」4（分派结论）。
  FileReferenceServiceRow,
  ApiSessionControllerHost,
  // 「会话已读状态」的宿主半：浏览器半那几条 `sessionStatus/follow` 的 endpoint 由它导出。
  SessionStatusHost,
  // `fileReferences` 组的宿主面（自派发）：上游把 `@Remote` 标在基类上，网关的 SRC 回退扫不到。
  FileReferencesEndpointRow,
]);
