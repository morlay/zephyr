// `session/created` 的**归属触发行**（workspace 域）：每条新会话按它的 cwd 归属到已注册工作区并广播。
//
// 为什么是事件而不是方法位覆写：上游 `session/create` 与 `session/fork` 的落点没有可用的挂点
// （`api-session/added` 由上游 `SessionController` 自己 emit；`session/created` 是会话进入存储时上游
// `SessionStore` 的契约事件，`create` 与 `fork` 都发）。这一行只做「事件 → `SessionWorkspace` 接缝」，
// 归属语义在 `SessionWorkspaceHost.attachCreated`；对话域的装配行不持有归属语义。
//
// 失败只记录、不抛：`session/created` 的同步抛会 veto 创建并回滚（上游契约），异步 rejection 由 cordis 记日志；
// 所以归属失败不 veto 建会话（取舍见 `packages/agent/dsh-workspace/.agents/designs/20261027-新会话归属工作区.md` 的「取舍」1）。
import { inject, Injectable, Logger, type Context, type OnInit } from "@morlay/zephyr";
import {
  SessionId,
  SessionWorkspace,
  type SessionWorkspaceCreated,
} from "@morlay/dsh-session/contract";

/** `session/created` 的载荷里本行用到的几格（`Session` 的运行期形状）。 */
interface CreatedSession extends SessionWorkspaceCreated {
  /** 会话来源：`subagent` 的会话不进侧栏分组（不归属工作区）。 */
  readonly origin?: string;
}

/**
 * `session/created` 的载荷 → 归属输入（按运行期字段判过再取，不写断言）。
 * @param value - 事件的 `session` 参数。
 * @returns 身份 / cwd / origin，或形状不对时 `undefined`。
 */
function createdOf(value: unknown): CreatedSession | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const id: unknown = Reflect.get(value, "id");
  const header: unknown = Reflect.get(value, "header");
  if (typeof id !== "string" || typeof header !== "object" || header === null) return undefined;
  const cwd: unknown = Reflect.get(header, "cwd");
  const origin: unknown = Reflect.get(header, "origin");
  return {
    sessionId: SessionId(id),
    ...(typeof cwd === "string" ? { cwd } : {}),
    ...(typeof origin === "string" ? { origin } : {}),
  };
}

/** 新会话归属的触发行：事件 → `SessionWorkspace` 接缝。 */
@Injectable()
export class SessionWorkspaceAttach implements OnInit {
  /** 归属接缝：**必需注入**——没有提供者时装配期报错，不静默少一段归属。 */
  private readonly workspace = inject(SessionWorkspace);

  private readonly logger = inject.optional(Logger);

  /**
   * 订阅上游 `session/created`：`create`（新建 / 复用 blank）与 `fork`（普通 / side）都经它。
   * @param ctx - 本行的 ctx（事件随行 fiber 销毁）。
   */
  onInit(ctx: Context): void {
    ctx.on("session/created", (session: unknown) => {
      this.onCreate(session);
    });
  }

  /**
   * 一条新会话进入存储：按 cwd 归属；`subagent` 的会话不归属（不进侧栏分组）。
   * @param session - 事件的 `session` 参数（运行期收窄后使用）。
   */
  private onCreate(session: unknown): void {
    const created = createdOf(session);
    if (created === undefined || created.origin === "subagent") return;
    void this.workspace.attachCreated(created).catch((error: unknown) => {
      // 生产诊断：归属失败不影响建会话（会话已在 store 里），只留一行摘要。
      this.logger?.warn(
        `workspace: 新会话 ${String(created.sessionId)} 归属工作区失败（会话本身已建好）：${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }
}
