// workspace 域的**造数据替身**：内存注册表，成员与 `WorkspaceRegistry` 契约**逐条对齐**。
//
// 这里不用 `as never` 抹类型：契约新增/改名时这个替身应当编译失败（它是接口漂移的第二重保障）。
// 行的形状同样取自契约（`get` 的返回类型），所以 `Workspace` 的成员变了也会在这里红。
import type {
  Environment,
  EnvironmentResource,
  EnvironmentStore,
} from "@deepseek-ai/dsh-workspace/types";
import { stat } from "node:fs/promises";
import { Injectable } from "@morlay/zephyr";
import { EnvironmentId, WorkspaceId, WorkspaceRegistry } from "@morlay/dsh-workspace/contract";

/** 一行工作区：形状直接取契约 `get` 的返回类型（不另抄一份）。 */
export type FakeWorkspace = NonNullable<ReturnType<WorkspaceRegistry["get"]>>;

/** 挂载记录（供 `SessionWorkspace` 的用例断言）。 */
export interface AttachRecord {
  readonly workspaceId: string;
  readonly sessionId: string;
}

const STAMP = "2026-01-01T00:00:00.000Z";

/**
 * 目录路径 → 替身环境的身份（按路径派生，不生成 uuid）。
 * @param path - 工作区的主目录。
 * @returns 环境的品牌身份。
 */
export function environmentIdOf(path: string): EnvironmentId {
  return EnvironmentId(`e-${path}`);
}

/** 一个目录的默认环境（资源只有主目录一项）。 */
function environmentOf(path: string): Environment {
  return {
    id: environmentIdOf(path),
    resources: [{ kind: "dir", path }],
    createdAt: STAMP,
    updatedAt: STAMP,
  };
}

/** 内存环境表：替身注册表 `environments` 成员的实现。 */
export class FakeEnvironmentStore implements EnvironmentStore {
  private readonly rows = new Map<EnvironmentId, Environment>();

  /**
   * 登记一个目录的默认环境。
   * @param path - 目录路径。
   * @returns 登记的环境。
   */
  put(path: string): Environment {
    const environment = environmentOf(path);
    this.rows.set(environment.id, environment);
    return environment;
  }

  get(id: EnvironmentId): Environment | undefined {
    return this.rows.get(id);
  }

  require(id: EnvironmentId): Environment {
    const environment = this.rows.get(id);
    if (environment === undefined) throw new Error(`[fake-workspace] 没有环境 ${String(id)}`);
    return environment;
  }

  mainDirectory(id: EnvironmentId): string {
    const main = this.require(id).resources[0];
    return main.path;
  }

  async setResources(
    id: EnvironmentId,
    resources: readonly EnvironmentResource[],
  ): Promise<Environment> {
    const current = this.require(id);
    const first = resources[0];
    if (first === undefined) throw new Error("[fake-workspace] 环境的资源列表不能为空");
    const next: Environment = {
      ...current,
      resources: [first, ...resources.slice(1)],
      updatedAt: STAMP,
    };
    this.rows.set(id, next);
    return next;
  }

  async unavailable(resources: readonly EnvironmentResource[]): Promise<EnvironmentResource[]> {
    const missing: EnvironmentResource[] = [];
    for (const resource of resources) {
      if (!(await isDirectory(resource.path))) missing.push(resource);
    }
    return missing;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * 造一行工作区。
 * @param path - 工作区目录（同时派生 id、默认环境身份与标题）。
 * @param onAttach - `attachSession` 被调用时收到通知（记录到注册表里）。
 * @returns 满足 `Workspace` 形状的行。
 */
export function workspaceOf(path: string, onAttach?: (sessionId: string) => void): FakeWorkspace {
  // 上游 `attachSession` 会把 id 收进 `sessionIds`（并据此判「谁在哪个工作区」）：替身照做，
  // 否则读成员归属的代码路径在替身上永远读不到东西（侧栏分组按 `sessionIds` 筛）。
  const sessionIds: FakeWorkspace["sessionIds"][number][] = [];
  return {
    id: WorkspaceId(`w-${path}`),
    defaultEnvironmentId: environmentIdOf(path),
    title: path.split("/").at(-1) ?? path,
    sessionIds,
    createdAt: STAMP,
    updatedAt: STAMP,
    setTitle: async (): Promise<void> => {},
    attachSession: async (sessionId): Promise<void> => {
      onAttach?.(sessionId);
      if (!sessionIds.includes(sessionId)) sessionIds.push(sessionId);
    },
    insertSessionBefore: async (): Promise<void> => {},
    // 上游 `detachSession`：从成员表摘除，幂等（不在表里就不动）。
    detachSession: async (sessionId): Promise<void> => {
      const index = sessionIds.indexOf(sessionId);
      if (index !== -1) sessionIds.splice(index, 1);
    },
    // 上游 0.2.3：按 `sessionIds` 顺序返回已索引的 header，不做持久化 I/O（这里没有索引，返回空）。
    getSessionHeaders: () => [],
  };
}

/** 内存注册表。 */
@Injectable()
export class FakeWorkspaceRegistry extends WorkspaceRegistry {
  readonly rows: FakeWorkspace[] = [];

  /** 挂载记录（供 `SessionWorkspace` 的用例断言）。 */
  readonly attached: AttachRecord[] = [];

  readonly archivedSessionIds: WorkspaceRegistry["archivedSessionIds"] = [];

  readonly pinnedSessionIds: WorkspaceRegistry["pinnedSessionIds"] = [];

  private readonly environmentStore = new FakeEnvironmentStore();

  readonly environments: WorkspaceRegistry["environments"] = this.environmentStore;

  /**
   * 播种一行工作区（连同它的默认环境）。
   * @param path - 工作区目录。
   * @param onAttach - `attachSession` 被调用时收到通知。
   * @returns 新行。
   */
  seed(path: string, onAttach?: (sessionId: string) => void): FakeWorkspace {
    this.environmentStore.put(path);
    const workspace = workspaceOf(path, onAttach);
    this.rows.push(workspace);
    return workspace;
  }

  readonly initializeDefault: WorkspaceRegistry["initializeDefault"] = async () => undefined;

  readonly create: WorkspaceRegistry["create"] = async (path) =>
    this.seed(path, (sessionId) => {
      this.attached.push({ workspaceId: `w-${path}`, sessionId });
    });

  readonly resolveByPath: WorkspaceRegistry["resolveByPath"] = async (path) => {
    const id = environmentIdOf(path);
    return this.rows.find((row) => row.defaultEnvironmentId === id);
  };

  readonly findByMainDirectory: WorkspaceRegistry["findByMainDirectory"] = async (path) =>
    this.rows.filter((row) => {
      const environment = this.environmentStore.get(row.defaultEnvironmentId);
      const main = environment?.resources[0];
      return main !== undefined && main.path === path;
    });

  readonly resolveBySession: WorkspaceRegistry["resolveBySession"] = (sessionId) =>
    this.rows.find((row) => row.sessionIds.includes(sessionId));

  readonly get: WorkspaceRegistry["get"] = (id) => this.rows.find((row) => row.id === id);

  readonly list: WorkspaceRegistry["list"] = () => [...this.rows];

  readonly delete: WorkspaceRegistry["delete"] = async () => true;

  readonly insertBefore: WorkspaceRegistry["insertBefore"] = async () => [];

  readonly archiveSession: WorkspaceRegistry["archiveSession"] = async (): Promise<void> => {};

  /** 归档一个工作区名下的全部会话（契约成员：替身按「没有活跃会话」回空清单）。 */
  readonly archiveAllSessions: WorkspaceRegistry["archiveAllSessions"] = async () => [];

  readonly unarchiveSession: WorkspaceRegistry["unarchiveSession"] = async (): Promise<void> => {};

  readonly pinSession: WorkspaceRegistry["pinSession"] = async (): Promise<void> => {};

  readonly unpinSession: WorkspaceRegistry["unpinSession"] = async (): Promise<void> => {};

  /**
   * 删除会话（契约成员）：替身没有会话存储，也不跑上游的子代理集，只把它从各工作区的成员表里摘掉。
   * @param sessionId - 要删除的会话。
   * @returns 被删掉的会话（root 在前，替身只有它自己）。
   */
  readonly deleteSession: WorkspaceRegistry["deleteSession"] = async (sessionId) => {
    for (const row of this.rows) await row.detachSession(sessionId);
    return [sessionId];
  };
}
