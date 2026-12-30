// `WorkspaceFilesEndpoint` 的**客户端形态**：只消费、不实现。
//
// 六个方法都**显式转发**（不用 `@RemoteClientDecorator()` 的生成转发）：这里的 wire 是位置参数
// （`list(sessionId, location)`、`read(sessionId, location, range)` …），而生成转发的 unary 兜底是
// `invoke('<组>/<方法>', { request: 实参[0] })`——只包第一个实参，其余会丢。
//
// **挂载归装载行**（`RemoteGroupsClient`）：本类的 `extends` 就是「这一组在浏览器里声明了」，
// descriptor 由契约上的 `loadTypertRemote` 给出——类里不写 `$mount`。手写那一步的参数（尤其 `package`，
// 上游 registry 的**去重键**）被各域各抄一份时，同一个包的两组就撞 `typert: Remote package "X" is already registered`。
// 消费方：右栏「文件夹」标签与 `file` 资源 provider（都读 `remote.workspaceFiles`）。
//
// `remote` 字段在这里显式声明：契约类不继承 `RemoteClientBase`（那个基类带 `inject(RemoteClient)`，
// 而契约被宿主侧共用，宿主没有 `remote` 这个服务）。
import type {
  WorkspaceByteReadOptions,
  WorkspaceDirectoryListing,
  WorkspaceFileBytes,
  WorkspaceFileRange,
  WorkspaceFileSearchRequest,
  WorkspaceFileSearchResult,
  WorkspaceFileStat,
  WorkspaceFileText,
  WorkspaceFileWatchFrame,
  WorkspaceLocation,
} from "@deepseek-ai/dsh-api-workspace-files";
import type { SessionId } from "@morlay/dsh-session/contract";

import { requireGroupFace } from "@morlay/zephyr-app/ui";
import { groupNameOf, remoteClientOf } from "@morlay/zephyr-app/contract";
import { WorkspaceFilesEndpoint } from "@morlay/dsh-workspace/endpoint";

/** `remote.<组名>` 的变更流面：本类只用这一个方法（`invoke` 只回一个值，拿不到逐帧句柄）。 */
interface ChangesFace {
  changes(
    sessionId: SessionId,
    location: WorkspaceLocation,
    signal?: AbortSignal,
  ): AsyncIterable<WorkspaceFileWatchFrame>;
}

/** 一层普通对象（下面每个守卫的第一道判据）。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** 这几个字段都是字符串。 */
function hasStrings(value: Record<string, unknown>, names: readonly string[]): boolean {
  return names.every((name) => typeof value[name] === "string");
}

/**
 * 目录清单：`path` 字符串 + `entries` 数组（类型上必需的两位；条目内部字段由消费方按需读）。
 * @param value - `invoke("list")` 的读数。
 * @returns 是目录清单为 `true`。
 */
function isDirectoryListing(value: unknown): value is WorkspaceDirectoryListing {
  return isRecord(value) && typeof value["path"] === "string" && Array.isArray(value["entries"]);
}

/**
 * 文件元信息：`absolutePath` 与 `version` 两个字符串（其余字段都可省略）。
 * @param value - `invoke("stat")` 的读数。
 * @returns 是元信息为 `true`。
 */
function isFileStat(value: unknown): value is WorkspaceFileStat {
  return isRecord(value) && hasStrings(value, ["absolutePath", "version"]);
}

/**
 * 一页文本：元信息 + `text` / `offset` / `lines` / `eof`。
 * @param value - `invoke("read")` 的读数。
 * @returns 是一页文本为 `true`。
 */
function isFileText(value: unknown): value is WorkspaceFileText {
  if (!isRecord(value) || !hasStrings(value, ["absolutePath", "version", "text"])) return false;
  return (
    typeof value["offset"] === "number" &&
    typeof value["lines"] === "number" &&
    typeof value["eof"] === "boolean"
  );
}

/**
 * 一段字节：元信息 + `data`（原生字节）/ `offset` / `eof`。
 *
 * 浏览器里 `data` 是 `Blob`：一元 Remote 结果把 `Uint8Array` 编成 `Blob`（上游 `RemoteDecoded`，
 * 0.4.1-alpha.1 起；宿主面仍是 `Uint8Array`）。两种都收——类型面沿用上游 `WorkspaceFileBytes`，
 * 本仓没有按 `Uint8Array` 读它的消费方（消费者是上游 `ui-sidebar-documentpreview` 那一行）。
 * @param value - `invoke("readBytes")` 的读数。
 * @returns 是一段字节为 `true`。
 */
function isFileBytes(value: unknown): value is WorkspaceFileBytes {
  if (!isRecord(value) || !hasStrings(value, ["absolutePath", "version"])) return false;
  return (
    (value["data"] instanceof Uint8Array || value["data"] instanceof Blob) &&
    typeof value["offset"] === "number" &&
    typeof value["eof"] === "boolean"
  );
}

/**
 * 搜索结论：`matches` 数组 + 两个布尔。
 * @param value - `invoke("search")` 的读数。
 * @returns 是搜索结论为 `true`。
 */
function isSearchResult(value: unknown): value is WorkspaceFileSearchResult {
  return (
    isRecord(value) &&
    Array.isArray(value["matches"]) &&
    typeof value["truncated"] === "boolean" &&
    typeof value["incomplete"] === "boolean"
  );
}

/**
 * `remote.<组名>` 上有没有变更流那一个方法。
 * @param value - 读口给的方法表。
 * @returns 有它为 `true`。
 */
function isChangesFace(value: unknown): value is ChangesFace {
  return isRecord(value) && typeof Reflect.get(value, "changes") === "function";
}

/**
 * 读口的窄化：面上有 `changes` 才算变更流面。
 * @param face - 读口给的方法表。
 * @returns 窄化后的面；缺方法 `undefined`。
 */
function changesFaceOf(face: Record<string, unknown>): ChangesFace | undefined {
  return isChangesFace(face) ? face : undefined;
}

/** `workspaceFiles` 组的客户端契约实例。 */
export class WorkspaceFilesEndpointClient extends remoteClientOf(WorkspaceFilesEndpoint) {
  /** 转发目标：`remote.workspaceFiles`（`$mount` 之后的调用面）。 */
  /**
   * 这一组的组名（wire 上的 `workspaceFiles`）：报错文案与断言用它，不手抄字符串。
   * @returns wire 上的组名。
   */
  get name(): string {
    return groupNameOf(this.constructor);
  }

  /**
   * 列一个目录：wire 是 `{ workspaceFileScopeId: sessionId, location }`（位置实参按 `parameters` 映射成命名参数）。
   * @param sessionId - 会话身份。
   * @param location - 目标位置（主机 + 绝对路径）。
   * @returns 目录清单。
   */
  override async list(
    sessionId: SessionId,
    location: WorkspaceLocation,
  ): Promise<WorkspaceDirectoryListing> {
    return this.checked(
      "list",
      await this.invoke("list", { workspaceFileScopeId: sessionId, location }),
      isDirectoryListing,
    );
  }

  /**
   * 读一段文本：wire 是 `{ workspaceFileScopeId: sessionId, location, range }`。
   * @param sessionId - 会话身份。
   * @param location - 目标位置（主机 + 绝对路径）。
   * @param range - 行窗口。
   * @returns 这一页的文本。
   */
  override async read(
    sessionId: SessionId,
    location: WorkspaceLocation,
    range: WorkspaceFileRange,
  ): Promise<WorkspaceFileText> {
    return this.checked(
      "read",
      await this.invoke("read", { workspaceFileScopeId: sessionId, location, range }),
      isFileText,
    );
  }

  /**
   * 读字节：wire 是 `{ workspaceFileScopeId: sessionId, location, options }`。
   * @param sessionId - 会话身份。
   * @param location - 目标位置（主机 + 绝对路径；`options.baseFile` 给了就相对它的目录）。
   * @param options - 字节窗口。
   * @returns 字节窗口（浏览器里 `data` 是 `Blob`）。
   */
  override async readBytes(
    sessionId: SessionId,
    location: WorkspaceLocation,
    options: WorkspaceByteReadOptions,
  ): Promise<WorkspaceFileBytes> {
    return this.checked(
      "readBytes",
      await this.invoke("readBytes", { workspaceFileScopeId: sessionId, location, options }),
      isFileBytes,
    );
  }

  /**
   * 文件元信息：wire 是 `{ workspaceFileScopeId: sessionId, location }`。
   * @param sessionId - 会话身份。
   * @param location - 目标位置（主机 + 绝对路径）。
   * @returns 文件元信息。
   */
  override async stat(
    sessionId: SessionId,
    location: WorkspaceLocation,
  ): Promise<WorkspaceFileStat> {
    return this.checked(
      "stat",
      await this.invoke("stat", { workspaceFileScopeId: sessionId, location }),
      isFileStat,
    );
  }

  /**
   * 搜索：wire 是 `{ workspaceFileScopeId: sessionId, location, request }`。
   * @param sessionId - 会话身份。
   * @param location - 被搜索的目录（主机 + 绝对路径）。
   * @param request - 查询与范围。
   * @returns 命中结果。
   */
  override async search(
    sessionId: SessionId,
    location: WorkspaceLocation,
    request: WorkspaceFileSearchRequest,
  ): Promise<WorkspaceFileSearchResult> {
    return this.checked(
      "search",
      await this.invoke("search", { workspaceFileScopeId: sessionId, location, request }),
      isSearchResult,
    );
  }

  /**
   * 变更流：走 `$mount` 之后的 `remote.workspaceFiles` 面（流要有逐帧句柄，`invoke` 只回一个值）。
   * @param sessionId - 会话身份。
   * @param location - 目标位置（主机 + 绝对路径）。
   * @param signal - 取消信号。
   * @returns 逐帧的变更。
   */
  override changes(
    sessionId: SessionId,
    location: WorkspaceLocation,
    signal?: AbortSignal,
  ): AsyncIterable<WorkspaceFileWatchFrame> {
    // 组面就位与「方法在不在」的收窄由读口统一（未就位 / 缺方法都是 `RemoteGroupNotReadyError`）。
    const face = requireGroupFace(this.remote, WorkspaceFilesEndpoint, changesFaceOf);
    return face.changes(sessionId, location, signal);
  }

  /**
   * 一次 unary 调用：端点名由组名（契约上的 `@RemoteGroup`）与方法名拼出，不另写字符串表。
   *
   * `args` 的**键**是端点契约声明的那几个（`@RemoteMethod({ parameters })`，如 `workspaceFileScopeId`）：
   * 宿主侧 `registerRemoteGroup` 按声明逐个取 `args[名字]`，键名对不上就是「每个实参都是 undefined」。
   * @param method - 方法名。
   * @param args - wire 的命名参数。
   * @returns 宿主给的原样值。
   */
  private async invoke(method: string, args: Readonly<Record<string, unknown>>): Promise<unknown> {
    return await this.transport.invoke(`${this.name}/${method}`, { args });
  }

  /**
   * 一次 unary 调用的返回值：按契约里的形状校验一次，不是就抛（带组名、方法名与读数）。
   * @param method - 方法名（报错用）。
   * @param value - `invoke` 交回的值。
   * @param is - 该方法的返回类型守卫。
   * @returns 收窄后的返回值。
   * @throws Error 返回值不是契约里的形状。
   */
  private checked<T>(
    method: string,
    value: unknown,
    is: (candidate: unknown) => candidate is T,
  ): T {
    if (is(value)) return value;
    throw new Error(
      `remote.${this.name}/${method} 的返回不是契约里的形状：${JSON.stringify(value)?.slice(0, 200) ?? String(value)}`,
    );
  }
}
