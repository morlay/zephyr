// 「会话归属到哪个目录 / 哪个 workspace」的接缝（host 侧）。
//
// 为什么单独一条接缝：新会话进入存储之后要挂到 workspace 上（更新 `sessionIds` 并广播），
// 而 `@morlay/dsh-session` **不能**依赖 `@morlay/dsh-workspace`（后者已依赖前者，反向会成环）。
// 这里声明「一条新会话归属到已注册的工作区并广播」一件事，实现由 workspace 那一侧提供，
// 装配层把它们接起来。
//
// 契约归属：本仓自造 —— 上游没有这个服务面（`contextServices` 的 206 个键里没有会话归属/工作区挂载这一条；
// 这一面存在的原因是**依赖方向**：本包不能依赖 `@morlay/dsh-workspace`，反向会成环）。
//
// 本仓自有的端口：上游没有对应的服务名，所以不带 `@Injectable({ name })`。
import type { SessionId } from "@deepseek-ai/dsh-session";
import { Injectable } from "@morlay/zephyr";

/** 一条刚进入存储的会话（`session/created` 的归属输入）。 */
export interface SessionWorkspaceCreated {
  /** 新会话的身份。 */
  readonly sessionId: SessionId;
  /** 会话 header 的 cwd；没给时实现按环境事实（`AppEnv` 的起始目录）回落，两样都没有时是空操作。 */
  readonly cwd?: string;
}

@Injectable()
export abstract class SessionWorkspace {
  /**
   * 把一条新建的会话归属到已注册的工作区，并广播这次归属（`attach` 幂等 + `upsert` 帧）。
   *
   * 不变量：
   * - **会话已在某个工作区**（`session/create` 指名 `workspaceId` 时上游会挂、复用的 blank 会话本就归属）：
   *   保持原归属、只补广播——**不按 cwd 改挂**（不改写用户选的工作区，也不让一个会话落两个工作区）；
   * - 未归属：按会话 cwd 归属，**只认已注册的工作区**（不按 cwd 懒创建）；cwd 不是已注册工作区
   *   （或目录不可解析）时是**正常空操作**，不抛；
   * - `attachSession` 失败（上游抛）**向上抛**给调用方记录/处置。
   * @param session - 新会话的身份与 cwd。
   * @returns 归属动作完成（或空操作）时 resolve。
   */
  abstract attachCreated(session: SessionWorkspaceCreated): Promise<void>;
}
