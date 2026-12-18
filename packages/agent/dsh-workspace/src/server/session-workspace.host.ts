// `SessionWorkspace` 的 workspace 侧实现：把一条新建的会话（`session/created`）归属到已注册的工作区并广播
// （侧栏的会话树按 `workspace.sessionIds` 渲染，没有 upsert 帧页面上看不到新会话行）。
//
// 归属判定先看会话**已经在哪个工作区**（`WorkspaceRegistry` 的 `sessionIds`）：已在就保持原归属、只补广播；
// 未归属才按会话 cwd 找已注册工作区挂上——这样 `session/create` 指名 `workspaceId` 的会话不会被 cwd 改挂。
import { inject, Injectable } from "@morlay/zephyr";
import { AppEnv } from "@morlay/zephyr-app";
import { WorkspaceRegistry } from "@morlay/dsh-workspace/contract";
import { SessionWorkspace, type SessionWorkspaceCreated } from "@morlay/dsh-session/contract";
import { WorkspaceBroadcaster } from "@morlay/dsh-workspace";

/**
 * 目录解析失败的那两档错误码：路径不存在 / 中间不是目录。
 * @param error - `resolveByPath` 抛出的值。
 * @returns 是不是「这个 cwd 解析不出目录」（按不归属任何工作区算）。
 */
function isUnresolvablePath(error: unknown): boolean {
  const code: unknown =
    typeof error === "object" && error !== null ? Reflect.get(error, "code") : undefined;
  return code === "ENOENT" || code === "ENOTDIR";
}

@Injectable()
export class SessionWorkspaceHost extends SessionWorkspace {
  private readonly registry = inject(WorkspaceRegistry);

  private readonly stream = inject(WorkspaceBroadcaster);

  /** 会话没带 cwd 时的落点来源：`AppEnv` 的起始目录（与默认工作区同一个值）。 */
  private readonly appEnv = inject.optional(AppEnv);

  /**
   * 归属一条新建的会话并广播这次归属。
   *
   * 三种情形：
   * 1. 会话**已在某个工作区**（`session/create` 指名 `workspaceId` 时上游会挂；复用的 blank 会话本就归属）：
   *    保持原归属，只补一次 `upsert` 广播——不按 cwd 另挂（会把用户选的工作区换成"cwd 碰巧对应的那个"，
   *    还会让一个会话落进两个工作区）；
   * 2. 未归属：按会话 cwd 找**已注册**的工作区（默认工作区是"起始目录"，由装配面登记一次；
   *    这里**不按 cwd 自动创建**——陌生目录就不归属），`attachSession` 后广播 `upsert`；
   * 3. cwd 不是已注册工作区（或目录不可解析）：正常空操作。
   *
   * `attachSession` 失败（上游抛）向上抛给调用方。
   * @param session - 新会话的身份与 cwd。
   * @returns 归属与广播完成（或空操作）时 resolve。
   */
  async attachCreated(session: SessionWorkspaceCreated): Promise<void> {
    // 会话已在哪个工作区：保持原归属、只补广播（不改挂到 cwd 对应的那个）。
    const existing = this.registry
      .list()
      .find((workspace) => workspace.sessionIds.includes(session.sessionId));
    if (existing !== undefined) {
      this.stream.broadcastUpsert(String(existing.id));
      return;
    }
    // 未归属：会话带 cwd 优先；没带才问 `AppEnv`（环境事实只有一个来源，不在别处猜 cwd）。
    const cwd = session.cwd ?? this.appEnv?.defaultWorkingDirectory;
    if (cwd === undefined) return;
    const workspace = await this.workspaceOfPath(cwd);
    if (workspace === undefined) return;
    // 上游 `attachSession` 会按会话 header 的 cwd 校验它确实属于这个 workspace 的目录（幂等：已 accounted 不写）。
    await workspace.attachSession(session.sessionId);
    // attach 之后 `sessionIds` 变了，但这条路不走 workspace 命令：不广播的话页面上看不到新会话行。
    this.stream.broadcastUpsert(String(workspace.id));
  }

  /**
   * 按目录找已注册的工作区。
   *
   * `resolveByPath` 在目录不可解析时 reject（`realpath` 失败）：按「不归属任何工作区」算；
   * 其它错误原样抛给调用方，不吞。
   * @param cwd - 会话的 cwd。
   * @returns 该目录的工作区，或 `undefined`。
   */
  private async workspaceOfPath(cwd: string): Promise<ReturnType<WorkspaceRegistry["get"]>> {
    try {
      return await this.registry.resolveByPath(cwd);
    } catch (error) {
      if (!isUnresolvablePath(error)) throw error;
      return undefined;
    }
  }
}
