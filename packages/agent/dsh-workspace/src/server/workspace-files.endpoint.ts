// `workspaceFiles` 组的**宿主实现**：继承 `endpoint/` 的契约类，转发到上游 `WorkspaceFiles`。
//
// 组名与方法名都来自契约（`@RemoteGroup` / `@RemoteMethod`），这里只做两件事：把 wire 上的会话身份
// 解析成上游要的 `WorkspaceFileScope`，把六个方法接到上游实例上。
//
// 我们不用上游的 typert lookup 派发（wire 由 `MuxServer` 独占），所以「wire 上的 `SessionId` →
// 上游要的 `WorkspaceFileScope`」这一步在这里自己做；规则本身交给上游的 `scopeOf`（会话授权的主机与
// 目录根由它解析），本行不重写那一套。`location` 是 wire 上原样来的位置（主机 + 绝对路径），也原样
// 透传给上游。
//
// 应答是**裸值**（失败是异常）；`changes` 的帧也不包 `RemoteResult`（客户端按帧解，与 `workspace/follow` 同口径）。
import type {
  WorkspaceByteReadOptions,
  WorkspaceDirectoryListing,
  WorkspaceFileBytes,
  WorkspaceFileRange,
  WorkspaceFileScope,
  WorkspaceFileSearchRequest,
  WorkspaceFileSearchResult,
  WorkspaceFileStat,
  WorkspaceFileText,
  WorkspaceFileWatchFrame,
  WorkspaceLocation,
} from "@deepseek-ai/dsh-api-workspace-files";
import { SessionId } from "@morlay/dsh-session/contract";
import { inject, Injectable, type OnInit } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { WorkspaceFiles } from "@morlay/dsh-workspace/contract";
import { WorkspaceFilesEndpoint } from "@morlay/dsh-workspace/endpoint";
import { isWorkspaceFilesFace } from "@morlay/dsh-workspace";

/** unary 的 wire 不带信号：上游签名要一个 `AbortSignal`（流式那条会拿真正的取消信号）。 */
const signalOf = (): AbortSignal => new AbortController().signal;

/** `workspaceFiles` 组的宿主实现。 */
@RemoteGroup()
@Injectable()
export class WorkspaceFilesEndpointRow extends WorkspaceFilesEndpoint implements OnInit {
  /** 上游 `WorkspaceFiles` 的适配行发布的就是 `WorkspaceFiles`（那六个方法 + `scopeOf`）。 */
  private readonly files = inject(WorkspaceFiles);

  onInit(): void {
    // 装配期就报「上游实例与 wire 面不同步」，而不是等第一次请求炸成
    // `this.files.list is not a function`。
    if (!isWorkspaceFilesFace(this.files)) {
      throw new Error(
        "workspaceFiles: 上游实例缺少 scopeOf / read / readBytes / stat / list / search / changes",
      );
    }
  }

  override async list(
    workspaceFileScope: SessionId,
    location: WorkspaceLocation,
    signal?: AbortSignal,
  ): Promise<WorkspaceDirectoryListing> {
    return await this.files.list(
      await this.scopeOf(workspaceFileScope, signal),
      location,
      signal ?? signalOf(),
    );
  }

  override async read(
    workspaceFileScope: SessionId,
    location: WorkspaceLocation,
    range: WorkspaceFileRange,
    signal?: AbortSignal,
  ): Promise<WorkspaceFileText> {
    return await this.files.read(
      await this.scopeOf(workspaceFileScope, signal),
      location,
      range,
      signal ?? signalOf(),
    );
  }

  override async readBytes(
    workspaceFileScope: SessionId,
    location: WorkspaceLocation,
    options: WorkspaceByteReadOptions,
    signal?: AbortSignal,
  ): Promise<WorkspaceFileBytes> {
    return await this.files.readBytes(
      await this.scopeOf(workspaceFileScope, signal),
      location,
      options,
      signal ?? signalOf(),
    );
  }

  override async stat(
    workspaceFileScope: SessionId,
    location: WorkspaceLocation,
    signal?: AbortSignal,
  ): Promise<WorkspaceFileStat> {
    return await this.files.stat(
      await this.scopeOf(workspaceFileScope, signal),
      location,
      signal ?? signalOf(),
    );
  }

  override async search(
    workspaceFileScope: SessionId,
    location: WorkspaceLocation,
    request: WorkspaceFileSearchRequest,
    signal?: AbortSignal,
  ): Promise<WorkspaceFileSearchResult> {
    return await this.files.search(
      await this.scopeOf(workspaceFileScope, signal),
      location,
      request,
      signal ?? signalOf(),
    );
  }

  /** 变更帧：先解析作用域（异步），再把上游的帧原样转出去。 */
  override async *changes(
    workspaceFileScope: SessionId,
    location: WorkspaceLocation,
    signal?: AbortSignal,
  ): AsyncIterable<WorkspaceFileWatchFrame> {
    yield* this.files.changes(
      await this.scopeOf(workspaceFileScope, signal),
      location,
      signal ?? signalOf(),
    );
  }

  /**
   * wire 上的会话身份 → 上游要的 `WorkspaceFileScope`。
   * @param sessionId - wire 上的会话身份（`workspaceFileScopeId` 那一格）。
   * @param signal - 取消信号（冷会话读取用）。
   * @returns 上游解析出的会话作用域（授权的主机与目录根）。
   */
  private async scopeOf(sessionId: SessionId, signal?: AbortSignal): Promise<WorkspaceFileScope> {
    const scope = await this.files.scopeOf(sessionId, signal);
    if (scope === undefined)
      throw new Error(`workspaceFiles: 会话 "${String(sessionId)}" 解析不出工作区根`);
    return scope;
  }
}
