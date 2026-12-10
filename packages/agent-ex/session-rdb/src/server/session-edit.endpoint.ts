// `sessionEdit` 组的宿主实现：把 `rewind` 转发到能力面的写口。
//
// 截断这件事有两处在能力面**之外**、必须在同一个动作里收口：
//   ① 先停这个会话的 agent（写口里那份 `stopAgent` 只在「控制面与持久化同一装配」时才有值，
//      生产里两者常常是两次装配——这里显式停，别指望那边）；
//   ② 截断之后复位它的 **turn 游标**（`resetTurnCursor`），重放那一轮才会复用被截掉那一轮的号。
// 少了 ② 的表现：消息发出去了、`session/prompt` 也回了 accepted，但 turn 跳号，上游按 turn 折叠的投影
// 找不到它——界面上就是「一直排队，不到 LLM」。旧分支是这么做的（`phase.lastTurn = lastSeedTurn`）。
//
// 错误码透传是自动的：写口抛的是 `SessionStoreError`（带 `code`），`asRemoteResult` 把它原样带到 wire 上。
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import {
  asRdbStore,
  SessionAgentControl,
  type SessionRdbStore,
} from "@morlay/session-rdb/contract";
import {
  cutOf,
  SessionEditEndpoint,
  type SessionRewindRequest,
  type SessionRewindValue,
} from "@morlay/session-rdb/endpoint";
import { inject, Injectable } from "@morlay/zephyr";
import { RemoteGroup, asRemoteResult } from "@morlay/zephyr-app/contract";

@RemoteGroup()
@Injectable()
export class SessionEditEndpointDefault extends SessionEditEndpoint {
  private readonly persistence = inject(SessionPersistence);

  // 可选：只有数据面的装配（纯端点测试、只跑库的宿主）里没有它，那时只重写日志。
  private readonly agents = inject.optional(SessionAgentControl);

  override async rewind(request: SessionRewindRequest) {
    return await asRemoteResult(async (): Promise<SessionRewindValue> => {
      const target = targetOf(request);
      await this.stopAgent(request.sessionId);
      const store = asRdbStore(this.persistence);
      const outcome =
        "atSeq" in target
          ? await store.rewindSession(
              request.sessionId,
              target.atSeq,
              request.restore === undefined ? {} : { restore: request.restore },
            )
          : await this.recall(store, request.sessionId, target.eventSeq);
      // 游标跟着日志走：`lastTurn` 是保留段里最后一个 `turn/start` 的号。
      if (request.restore !== true && outcome.lastTurn !== undefined) {
        this.agents?.resetTurnCursor(request.sessionId, outcome.lastTurn);
      }
      return outcome;
    });
  }

  /**
   * 撤回一条消息：切点、重放范围与闭合从日志算，截断之后把后缀写回同一个会话。
   *
   * 顺序是硬的：先停 agent（截断之后不能再让旧轮往下跑），再读日志（读到的是停下来的那份），
   * 再截断、再写回。写回失败原样抛（带码）——不留「截断成功、后缀没写回」的静默半状态。
   * @param store - 数据面（日志读写口）。
   * @param sessionId - 会话。
   * @param eventSeq - 目标消息自身的 seq。
   * @returns 写口的结果加上写回条数。
   */
  private async recall(
    store: SessionRdbStore,
    sessionId: string,
    eventSeq: number,
  ): Promise<SessionRewindValue> {
    // 在途写先落定：切点是从**落盘的那份日志**算的，活会话的批量窗口里还压着事件时算出来会偏。
    await this.persistence.flush();
    const log = await store.load(sessionId);
    const cut = cutOf(log.events, eventSeq);
    const outcome = await store.rewindSession(sessionId, cut.atSeq);
    const suffixLength = await store.appendSuffix(sessionId, outcome.keptLength, cut.suffix);
    return { ...outcome, suffixLength };
  }

  /**
   * 停这个会话的 agent：**先停再截**（不是「有人在跑就拒」）。
   *
   * 停不干净（取消失败 / 迟迟不 idle）就让它抛：写口据此回 `SESSION_REWIND_LIVE`（稍后再试），
   * 而不是在被截掉的日志上继续跑旧 turn。
   * @param sessionId - 会话。
   */
  private async stopAgent(sessionId: string): Promise<void> {
    const agent = this.agents?.get(sessionId);
    if (agent === undefined) return;
    agent.cancel?.({ kind: "user" }, { keepInbox: true });
    await agent.whenIdle();
  }
}

// 这次调用是哪个形态：`atSeq` 是裸截断，`eventSeq` 是「撤回这条消息」（切点由宿主从日志算）。
// 恰好给一个，且必须是非负安全整数——都不是数字或两个都给 = 调用方说错了话，一行日志都不动。
function targetOf(
  request: SessionRewindRequest,
): { readonly atSeq: number } | { readonly eventSeq: number } {
  const { atSeq, eventSeq } = request;
  const isSeq = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;
  if (atSeq !== undefined && eventSeq === undefined && isSeq(atSeq)) return { atSeq };
  if (eventSeq !== undefined && atSeq === undefined && isSeq(eventSeq)) return { eventSeq };
  throw new TypeError(
    "sessionEdit/rewind 要 atSeq（裸截断）与 eventSeq（撤回这条消息）恰好给一个（非负安全整数）",
  );
}
