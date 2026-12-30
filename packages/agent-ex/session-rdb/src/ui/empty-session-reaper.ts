// 空会话的回收：**新建 → 什么都不做 → 切走**时把它删掉（用户定下的第 16 条）。
//
// 判据全在客户端，因为两件事只有浏览器知道：
// - 草稿只在 `dsh.conversation.<sessionId>` 那一格（宿主看不见），写了草稿就是「用过」；
// - 「有没有回合」在客户端已有权威口径：目录行的 `blank`（上游只认 `turn/start`，且一经有回合就再不翻回）。
//
// 触发点是**主视图换人**（`retainedBy.mainView` 从这一个挪到另一个），不是「清空」：清空还发生在归档与
// 切工作区时 —— 那两种顺手删会话就是错的。
//
// 服务端仍是最后一道：未归档 + 有回合的会话一律拒删（`SESSION_NOT_ARCHIVED`）。所以这一层判宽了也不会毁数据。
import { inject, Injectable, Logger, type Context, type OnInit } from "@morlay/zephyr";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { ResponseError } from "@morlay/zephyr-app/api";
import { BetterSessionApi } from "./better-session.api.ts";
import { draftIsEmpty } from "./session-editor/session-editor.store.ts";

// 重试的三次等待（毫秒）。
//
// 为什么需要重试：客户端释放会话引用是**本地**动作（`retainInfo` 的计数），而宿主那边的写句柄要等它自己收到
// 释放才关；两者之间有一个往返。这期间 `DELETE /sessions/{sessionId}` 回 `SESSION_LIVE`。回收是顺手做的后台动作，
// 用一个有界的等换掉「切走那一瞬恰好还在锁上」的漏删，比让会话永远留在侧栏划算。
const RETRY_DELAYS_MS = [0, 400, 1200] as const;

// 宿主的「这个会话还活着」：只有它值得再等一次。
const LIVE_CODE = "SESSION_LIVE";

/**
 * 等一会，可被本行的卸载打断。
 * @param ms - 等待毫秒数（0 表示不等待）。
 * @param signal - 本行的寿命信号：置位时立刻返回 `false`。
 * @returns `true` = 等到了；`false` = 本行已经卸载，别再往下走。
 */
async function waitUnless(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return false;
  if (ms === 0) return true;
  return await new Promise<boolean>((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve(false);
    };
    timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * 一次调用失败的域码：只有 `apiClient` 的统一错误体才算（其余失败给 `undefined`，由调用方留痕）。
 * @param error - 捕获到的失败。
 * @returns 失败时的域码（错误体里没有码时给空串）。
 */
function failureCodeOf(error: unknown): string | undefined {
  if (!(error instanceof ResponseError)) return undefined;
  return error.errors[0]?.code ?? "";
}

/**
 * 空会话的回收器：盯目录快照里「谁被主视图持有」，换人时把走掉的那个收掉。
 *
 * 只在**换人**时动手：主视图被清空（归档、切到没有工作区的空白页）不是「切走」，不删。
 */
@Injectable()
export class EmptySessionReaper implements OnInit {
  private readonly sessions = inject(SessionController);

  private readonly api = inject(BetterSessionApi);

  private readonly logger = inject(Logger);

  /** 本行的寿命：卸载时打断还在等的重试（不在关站时往外发删除）。 */
  private readonly lifetime = new AbortController();

  /** 最近一次读到的主视图会话（`undefined` = 还没有人坐着）。 */
  private current: string | undefined;

  /**
   * 盯上目录快照：换人时收掉走掉的那个。起手先记一次（页面重载时可能已经停在某个空会话上）。
   * @param ctx - 本行 ctx：订阅的撤销挂在它上面。
   */
  onInit(ctx: Context): void {
    ctx.effect(() =>
      this.sessions.list.subscribe(() => {
        this.reconcile();
      }),
    );
    ctx.effect(() => () => {
      this.lifetime.abort();
    });
    this.reconcile();
  }

  private reconcile(): void {
    const next = this.mainViewId();
    if (next === undefined || next === this.current) return;
    const leaving = this.current;
    this.current = next;
    if (leaving === undefined) return;
    void this.reap(leaving);
  }

  /**
   * 主视图现在是哪个会话（目录行上 `retainedBy.mainView > 0` 的那一行）。
   * @returns 会话 id；没有主视图时 `undefined`。
   */
  private mainViewId(): string | undefined {
    const state = this.sessions.list.getSnapshot();
    for (const id of state.ids) {
      if ((state.byId[id]?.retainedBy.mainView ?? 0) > 0) return String(id);
    }
    return undefined;
  }

  /**
   * 收掉一个刚被离开的会话。
   *
   * 失败只留痕：回收是顺手做的，它没有欠谁一次重试，用户也看不见（会话还在列表里）。
   * @param sessionId - 刚失去主视图的那个会话。
   */
  private async reap(sessionId: string): Promise<void> {
    try {
      if (!this.isEmpty(sessionId)) return;
      await this.requestDelete(sessionId);
    } catch (error: unknown) {
      this.logger.warn("空会话没能回收（%s）：%o", sessionId, error);
    }
  }

  /**
   * 这个会话是不是「新建之后什么都没做」。三条，缺一条就不删。
   *
   * `blank` 是上游对空会话的定义（还没 `turn/start`，也没被 engage 过）。它挡住的正是最要紧的那一类：
   * 打开一个有回合的老会话再切走，**一个请求都不发**（不是「发了被拒」）。
   * @param sessionId - 刚失去主视图的那个会话。
   * @returns 可以删时 `true`。
   */
  private isEmpty(sessionId: string): boolean {
    const id = SessionId(sessionId);
    const row = this.sessions.list.getSnapshot().byId[id];
    // 目录里查不到就当「不空」：删一条读不到的会话是赌。
    if (row === undefined || !row.blank) return false;
    const snapshot = this.sessions.binding(id)?.session.getSnapshot();
    // 已经发出去、但还没落成 `turn/start` 的那一条：`blank` 还没翻、宿主也还没写，删了就是把这条消息吞掉。
    // 这三个布尔都是客户端在 prompt 那一拍同步翻的，比宿主的事件早到；`inbox.hasUnsettled` 覆盖本地未落地的
    // 提交与服务端收件箱里还没处理的输入。
    if (
      snapshot !== undefined &&
      (snapshot.running ||
        snapshot.promptAttempted ||
        snapshot.awaitingFirstTurn ||
        snapshot.inbox.hasUnsettled)
    ) {
      return false;
    }
    return draftIsEmpty(sessionId);
  }

  /**
   * 发一次删除，宿主说「还活着」就隔一会再来（等待表见 `RETRY_DELAYS_MS`）。
   *
   * 「未归档」与「没有这个会话」都是**正常结论**（判据比宿主宽了一点点，或者别处刚删掉），不吵日志。
   * @param sessionId - 要删的会话。
   */
  private async requestDelete(sessionId: string): Promise<void> {
    for (const delayMs of RETRY_DELAYS_MS) {
      if (!(await waitUnless(delayMs, this.lifetime.signal))) return;
      try {
        await this.api.deleteSession({ sessionId });
        return;
      } catch (error: unknown) {
        const code = failureCodeOf(error);
        if (code === undefined) {
          this.logger.warn("空会话没能回收（%s）：%o", sessionId, error);
          return;
        }
        if (code === LIVE_CODE) continue;
        if (code !== "SESSION_NOT_ARCHIVED" && code !== "SESSION_NOT_FOUND") {
          this.logger.warn("空会话没能回收（%s）：%s", sessionId, code);
        }
        return;
      }
    }
  }
}
