// workspaces 行（浏览器侧）：**只提供服务**，数据面走 「工作区组」。
//
// 契约面与上游 `IWorkspaces` 一致（`ui-workspace` 的每个入口都按它调）。
// 内部用上游 `ClientWorkspaceModel` 做投影：baseline / upsert / remove / order / archived / pinned
// 的合并与快照缓存在那边已经写好，这里只负责**把流接上、把命令转发过去**——不重写一套状态机。
import {
  ClientWorkspaceModel,
  WorkspaceArchiveError,
  WorkspaceCreateError,
} from "@deepseek-ai/dsh-api-workspace-controller/client";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { RemoteGroupFaces } from "@morlay/zephyr-app/ui";
import type { WorkspaceRemote } from "@deepseek-ai/dsh-api-workspace-controller/client";
import { WorkspacesClient } from "@morlay/dsh-workspace/contract";
import { WorkspaceEndpoint } from "@morlay/dsh-workspace/endpoint";
import { workspaceRemoteOf } from "./workspace.endpoint.client.ts";

/** 一条 follow 帧（上游 `WorkspaceFollowFrame` 的判别式联合）。 */
type FollowFrame =
  | {
      readonly type: "baseline";
      readonly value: Parameters<ClientWorkspaceModel["replaceBaseline"]>[0];
    }
  | {
      readonly type: "replace";
      readonly value: Parameters<ClientWorkspaceModel["replaceBaseline"]>[0];
    }
  | {
      readonly type: "upsert";
      readonly workspace: Parameters<ClientWorkspaceModel["upsertView"]>[0];
    }
  | {
      readonly type: "remove";
      readonly workspaceId: Parameters<ClientWorkspaceModel["removeView"]>[0];
    }
  | {
      readonly type: "order";
      readonly workspaceIds: Parameters<ClientWorkspaceModel["replaceOrder"]>[0];
    }
  | {
      readonly type: "archived";
      readonly archivedSessionIds: Parameters<ClientWorkspaceModel["replaceArchived"]>[0];
    }
  | {
      readonly type: "pinned";
      readonly pinnedSessionIds: Parameters<ClientWorkspaceModel["replacePinned"]>[0];
    }
  | {
      readonly type: "environment";
      readonly environment: Parameters<ClientWorkspaceModel["upsertEnvironment"]>[0];
    }
  | {
      readonly type: "environmentRemoved";
      readonly environmentId: Parameters<ClientWorkspaceModel["removeEnvironment"]>[0];
    };

@Injectable()
export class WorkspaceControllerDefault extends WorkspacesClient implements OnInit, OnDispose {
  /** 组面就位的读口：注入它就把本行排到装载行之后（装配期的依赖边），不再自己收窄/抛错。 */
  private readonly faces = inject(RemoteGroupFaces);

  /**
   * 数据面：`ClientWorkspaceModel` 的 `remote` 参数要一个**真实例**。
   *
   * 不能在字段初始化时造：那一刻 `inject` 的字段还是占位符（`resolvePending` 之后才换成真身），
   * 捕获进来就成了「每个命令都 `this.remote.create is not a function`」。所以推迟到 `onInit`。
   */
  private model: ClientWorkspaceModel | undefined;

  /** 工作区目录（`ui-workspace` 的 `useWorkspaces` 读它）：模型本身就是 `WorkspaceSource`。 */
  get list(): WorkspacesClient["list"] {
    return this.modelOf();
  }

  /** 保存的环境（`IWorkspaces.environments`）：读口与订阅都转给模型（对象身份稳定，订阅不抖动）。 */
  readonly environments: WorkspacesClient["environments"] = {
    getSnapshot: () => this.modelOf().getEnvironments(),
    subscribe: (listener) => this.modelOf().subscribe(listener),
  };

  /** 最近一次资源检查判为不可用的目录（`IWorkspaces.unavailableDirectories`）。 */
  readonly unavailableDirectories: WorkspacesClient["unavailableDirectories"] = {
    getSnapshot: () => this.modelOf().getUnavailableDirectories(),
    subscribe: (listener) => this.modelOf().subscribeUnavailableDirectories(listener),
  };

  /** 这条行自己的取消信号（follow 流跟着它一起收尾）。 */
  private readonly lifetime = new AbortController();

  /**
   * 接上 follow 流：首帧 baseline 决定 `phase`，之后的增量由模型自己合并。
   *
   * 宿主没挂 `workspace` 这一组时保持 `pending` 空态（不假装 ready）。
   */
  onInit(): void {
    // 契约的返回面写的是**两半共用的上界**（`Reply<T> = T | RemoteResultWire<T>`：宿主回裸值、客户端回
    // `RemoteResult` 封装），而上游 `ClientWorkspaceModel` 只认客户端那一半——这里按它收窄一次。
    // 面来自 `remote.<组名>`（`WorkspaceEndpointClient` 的 `onInit` `$mount` 之后才有）：装配清单里它排在
    // 本行之前，所以这一行能直接读；读不到就是装配顺序错了，当场报（不漂成下游的 `undefined`）。
    this.model = new ClientWorkspaceModel(this.face());
    void this.consume();
  }

  /**
   * `workspace` 组的调用面（模型的每个命令与那条 follow 流都走它）。
   * @returns 与上游 `WorkspaceRemote` 同形的调用面。
   * @throws RemoteGroupNotReadyError 这一组还没就位（或方法面不完整）：装配顺序错了。
   */
  private face(): WorkspaceRemote {
    return this.faces.requireNow(WorkspaceEndpoint, workspaceRemoteOf);
  }

  /** 数据面；`onInit` 之前访问是装配错误，直接说清楚。 */
  private modelOf(): ClientWorkspaceModel {
    if (this.model === undefined) throw new Error("[workspaces] 行还没 onInit：装配顺序错了");
    return this.model;
  }

  onDispose(): void {
    this.lifetime.abort(new Error("workspaces row disposed"));
  }

  private async consume(): Promise<void> {
    try {
      for await (const frame of this.face().follow(this.lifetime.signal)) this.accept(frame);
    } catch (error) {
      if (this.lifetime.signal.aborted) return;
      // 事实型观测：哪条流、什么错误；不写「工作区加载失败」这种总结。
      console.error("[workspaces] workspace/follow 结束于错误：", error);
    }
  }

  /** 把一帧 follow 结果交给模型。 */
  private accept(frame: FollowFrame): void {
    switch (frame.type) {
      case "baseline":
      case "replace":
        this.modelOf().replaceBaseline(frame.value);
        return;
      case "upsert":
        this.modelOf().upsertView(frame.workspace);
        return;
      case "remove":
        this.modelOf().removeView(frame.workspaceId);
        return;
      case "order":
        this.modelOf().replaceOrder(frame.workspaceIds);
        return;
      case "archived":
        this.modelOf().replaceArchived(frame.archivedSessionIds);
        return;
      case "pinned":
        this.modelOf().replacePinned(frame.pinnedSessionIds);
        return;
      case "environment":
        this.modelOf().upsertEnvironment(frame.environment);
        return;
      case "environmentRemoved":
        this.modelOf().removeEnvironment(frame.environmentId);
    }
  }

  async create(
    input: Parameters<WorkspacesClient["create"]>[0],
  ): ReturnType<WorkspacesClient["create"]> {
    const result = await this.modelOf().create(input);
    if (!result.ok) throw new WorkspaceCreateError(result.error);
    return result.value.workspace;
  }

  async initializeDefault(signal?: AbortSignal): ReturnType<WorkspacesClient["initializeDefault"]> {
    const result = await this.modelOf().initializeDefault(signal);
    if (!result.ok) throw new WorkspaceCreateError(result.error);
    return result.value?.workspace;
  }

  async updateEnvironment(
    environmentId: Parameters<WorkspacesClient["updateEnvironment"]>[0],
    resources: Parameters<WorkspacesClient["updateEnvironment"]>[1],
    options?: Parameters<WorkspacesClient["updateEnvironment"]>[2],
  ): ReturnType<WorkspacesClient["updateEnvironment"]> {
    const result = await this.modelOf().updateEnvironment({
      environmentId,
      resources,
      ...(options?.acceptInstallationDirectory === true
        ? { acceptInstallationDirectory: true }
        : {}),
    });
    if (!result.ok) throw commandError("environment update", result.error);
    return result.value.environment;
  }

  async checkResources(
    resources: Parameters<WorkspacesClient["checkResources"]>[0],
  ): ReturnType<WorkspacesClient["checkResources"]> {
    return (await this.modelOf().checkResources({ resources })).ok;
  }

  /**
   * 目录是不是宿主的安装目录或其下（上游 `WorkspaceControllerClient.insideInstallationDirectory` 同口径：
   * 走一次 `checkResources`，宿主把落在安装目录里的目录单列在 `insideInstallationDirectory`）。
   * @param path - 要问的目录。
   * @returns 宿主把它标进安装目录内时为 `true`。
   */
  async insideInstallationDirectory(
    path: Parameters<WorkspacesClient["insideInstallationDirectory"]>[0],
  ): ReturnType<WorkspacesClient["insideInstallationDirectory"]> {
    const result = await this.modelOf().checkResources({ resources: [{ kind: "dir", path }] });
    return (
      result.ok &&
      result.value.insideInstallationDirectory?.some((resource) => resource.path === path) === true
    );
  }

  async rename(
    workspaceId: Parameters<WorkspacesClient["rename"]>[0],
    title: Parameters<WorkspacesClient["rename"]>[1],
  ): ReturnType<WorkspacesClient["rename"]> {
    const result = await this.modelOf().rename(workspaceId, title);
    if (!result.ok) throw commandError("rename", result.error);
    return result.value.workspace;
  }

  async delete(
    workspaceId: Parameters<WorkspacesClient["delete"]>[0],
  ): ReturnType<WorkspacesClient["delete"]> {
    const result = await this.modelOf().delete(workspaceId);
    if (!result.ok) throw commandError("delete", result.error);
  }

  async insertBefore(
    workspaceId: Parameters<WorkspacesClient["insertBefore"]>[0],
    beforeWorkspaceId?: Parameters<WorkspacesClient["insertBefore"]>[1],
  ): ReturnType<WorkspacesClient["insertBefore"]> {
    const result = await this.modelOf().insertBefore(workspaceId, beforeWorkspaceId);
    if (!result.ok) throw commandError("reorder", result.error);
  }

  async archiveSession(
    sessionId: Parameters<WorkspacesClient["archiveSession"]>[0],
    options?: Parameters<WorkspacesClient["archiveSession"]>[1],
  ): ReturnType<WorkspacesClient["archiveSession"]> {
    const result = await this.modelOf().archiveSession(sessionId, options);
    if (!result.ok) throw new WorkspaceArchiveError(result.error);
  }

  async archiveAllSessions(
    workspaceId: Parameters<WorkspacesClient["archiveAllSessions"]>[0],
  ): ReturnType<WorkspacesClient["archiveAllSessions"]> {
    const result = await this.modelOf().archiveAllSessions(workspaceId);
    if (!result.ok) throw new WorkspaceArchiveError(result.error);
    return result.value.newlyArchivedSessionIds;
  }

  async unarchiveSession(
    sessionId: Parameters<WorkspacesClient["unarchiveSession"]>[0],
  ): ReturnType<WorkspacesClient["unarchiveSession"]> {
    const result = await this.modelOf().unarchiveSession(sessionId);
    if (!result.ok) throw commandError("session unarchive", result.error);
  }

  async pinSession(
    sessionId: Parameters<WorkspacesClient["pinSession"]>[0],
  ): ReturnType<WorkspacesClient["pinSession"]> {
    const result = await this.modelOf().pinSession(sessionId);
    if (!result.ok) throw commandError("session pin", result.error);
  }

  async unpinSession(
    sessionId: Parameters<WorkspacesClient["unpinSession"]>[0],
  ): ReturnType<WorkspacesClient["unpinSession"]> {
    const result = await this.modelOf().unpinSession(sessionId);
    if (!result.ok) throw commandError("session unpin", result.error);
  }

  async insertSessionBefore(
    workspaceId: Parameters<WorkspacesClient["insertSessionBefore"]>[0],
    sessionId: Parameters<WorkspacesClient["insertSessionBefore"]>[1],
    beforeSessionId?: Parameters<WorkspacesClient["insertSessionBefore"]>[2],
  ): ReturnType<WorkspacesClient["insertSessionBefore"]> {
    const result = await this.modelOf().insertSessionBefore(
      workspaceId,
      sessionId,
      beforeSessionId,
    );
    if (!result.ok) throw commandError("move", result.error);
    return result.value.workspace;
  }
}

/** 上游的失败面（`RemoteFailure`）转成人能读的错误。 */
function commandError(operation: string, failure: { code: string; message: string }): Error {
  return new Error(`workspace ${operation} failed: ${failure.code}: ${failure.message}`);
}
