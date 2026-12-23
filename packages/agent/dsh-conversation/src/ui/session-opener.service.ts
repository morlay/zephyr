// 会话导航面的会话域实现行：路由行按作用域名投射（`ScopeOpeners.open("session", id)`），
// 这里把地址里的会话参数设成当前会话（与用户在侧栏点一个会话等效）。
//
// 装配期把自己注册成 `session` 作用域的 opener（作用域名取 `SESSION_SCOPE_NAME`，与 `@PageRoute(..., { scope })`
// 同一个常量；路由行只认作用域名，不认任何 `main` 键）；`SessionOpener` 令牌那一层已删，这个类只做注册。
//
// **地址先于目录**：刷新 / 深链的首帧里路由行同步 `sync()` 就会 `open("session", id)`，而会话目录的首次
// `refresh()` 还是异步的（`SessionControllerDefault.onInit` 的 `when(SessionEndpoint)` → `refresh()`），
// 此时 `sessions.retain(id)` 会抛 `sessions.retain: unknown session …`（目录里还没有这条摘要）。
// 所以 `open` 先看目录里有没有这条摘要：有就直接开；没有就订阅目录、等它出现再开——**不 await、不冒泡**
// （`open` 的调用方是同步的路由投射，异常会把首帧打断成白屏）。
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { UiWorkspaceClient } from "@morlay/dsh-conversation/contract";
import { SessionsClient } from "@morlay/dsh-session/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { ScopeOpeners, SESSION_SCOPE_NAME } from "@morlay/zephyr-ui/contract";

/**
 * 会话作用域的 opener 行：装配后把地址里的会话参数设成当前会话（不装路由行时没有调用方）。
 */
@Injectable()
export class SessionOpenerDefault implements OnInit, OnDispose {
  /** 会话导航面（`uiWorkspace` 契约；真实现由 `provideWorkspaceUi()` 装在前置行）。 */
  private readonly uiWorkspace: UiWorkspaceClient = inject(UiWorkspaceClient);

  /** 会话目录（摘要就绪的判据：`byId[id]` 在，`retain(id)` 才不会抛 unknown session）。 */
  private readonly sessions: SessionsClient = inject(SessionsClient);

  /** 按作用域名注册的 opener 表（路由行的可选面：不装路由行时缺席，这一行照常可用）。 */
  private readonly scopeOpeners = inject.optional(ScopeOpeners);

  private disposeOpener: (() => void) | undefined;

  /** 等目录就绪时要开的那个会话（没有在等时是 `undefined`）。 */
  private pending: SessionId | undefined = undefined;

  private disposePending: (() => void) | undefined = undefined;

  /** 装配期：把自己注册成 `session` 作用域的 opener（没有 `ScopeOpeners` 时跳过）。 */
  onInit(): void {
    this.disposeOpener = this.scopeOpeners?.register(SESSION_SCOPE_NAME, {
      open: (key) => {
        this.openSession(key);
      },
    });
  }

  /** 卸载：撤掉那条 opener 注册（同一 `scope` 只能一个 opener，不撤下次装就撞）与等目录的订阅。 */
  onDispose(): void {
    this.disposeOpener?.();
    this.disposeOpener = undefined;
    this.clearPending();
  }

  /**
   * 把某个会话设为当前会话。
   *
   * 目录里已有这条摘要就立刻开；还没有（刷新 / 深链的首帧）就等它出现在目录里再开——不 await、不抛。
   * @param sessionId - 会话 id（地址里 `{id}` 参数的值）。
   */
  openSession(sessionId: string): void {
    const id = SessionId(sessionId);
    if (!this.known(id)) {
      this.waitForCatalog(id);
      return;
    }
    try {
      this.uiWorkspace.openSession(id);
    } catch {
      // 目录竞态（刚查到又不在）：等它再出现时重试，不让异常冒到路由投射里。
      this.waitForCatalog(id);
    }
  }

  /**
   * 目录里有没有这个会话的摘要（`retain` 的校验口径）。
   * @param id - 会话 id。
   * @returns 有摘要为 true。
   */
  private known(id: SessionId): boolean {
    return this.sessions.list.getSnapshot().byId[id] !== undefined;
  }

  /**
   * 等目录里出现这个会话再开（只留一个等待目标；换目标或卸载时撤掉旧订阅）。
   * @param id - 要开的会话 id。
   */
  private waitForCatalog(id: SessionId): void {
    if (this.pending === id) return;
    this.clearPending();
    this.pending = id;
    this.disposePending = this.sessions.list.subscribe(() => {
      if (this.pending !== id || !this.known(id)) return;
      this.clearPending();
      this.openSession(String(id));
    });
    // 订阅的瞬间可能已经就绪（订阅回调只在变化时来）：再查一次。
    if (this.known(id)) this.openSession(String(id));
  }

  /** 撤掉等目录的订阅并清掉目标。 */
  private clearPending(): void {
    this.disposePending?.();
    this.disposePending = undefined;
    this.pending = undefined;
  }
}
