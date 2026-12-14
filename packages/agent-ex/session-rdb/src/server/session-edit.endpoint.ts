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
import type { SessionEvent } from "@morlay/dsh-session/contract";
import {
  asRdbStore,
  SessionAgentControl,
  type SessionRdbStore,
} from "@morlay/session-rdb/contract";
import {
  cutOf,
  SessionEditEndpoint,
  SessionStoreError,
  toPromptParts,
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
          : await this.recall(store, request.sessionId, target, request.replay === true);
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
   * **再判重放的内容投不投得回去**（判在截断之前：判在之后等于把它交给一次不可逆的动作），
   * 再截断、再写回。写回失败原样抛（带码）——不留「截断成功、后缀没写回」的静默半状态。
   * @param store - 数据面（日志读写口）。
   * @param sessionId - 会话。
   * @param target - 目标：消息自身的 seq，或**消息身份**（上游那个面只知道身份）。
   * @param replay - 这次动作要不要把内容重放回会话（重试那一支）：要，就先验内容投得回 wire。
   * @returns 写口的结果加上写回条数。
   */
  private async recall(
    store: SessionRdbStore,
    sessionId: string,
    target: { readonly eventSeq: number } | { readonly retractedUserMessageId: string },
    replay: boolean,
  ): Promise<SessionRewindValue> {
    // 在途写先落定：切点是从**落盘的那份日志**算的，活会话的批量窗口里还压着事件时算出来会偏。
    await this.persistence.flush();
    const log = await store.load(sessionId);
    const eventSeq =
      "eventSeq" in target
        ? target.eventSeq
        : seqOfMessage(log.events, target.retractedUserMessageId);
    const cut = cutOf(log.events, eventSeq);
    const retracted = retractedOf(log.events, eventSeq);
    // 重放的内容投不回 wire（带附件）时**一行都不动**：这条判据必须跑在截断之前。
    // 判在之后的话，用户点「重试」得到的是一条被软删的消息 + 一句「会话已撤回，但收尾失败」，
    // 而那条消息的附件也随它一起从读面上消失（真机事故的现场）。
    if (replay && retracted !== undefined) assertReplayable(retracted.content);
    const outcome = await store.rewindSession(sessionId, cut.atSeq);
    const suffixLength = await store.appendSuffix(sessionId, outcome.keptLength, cut.suffix);
    return { ...outcome, suffixLength, ...(retracted === undefined ? {} : { retracted }) };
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
type EditTarget =
  | { readonly atSeq: number }
  | { readonly eventSeq: number }
  | { readonly retractedUserMessageId: string };

function targetOf(request: SessionRewindRequest): EditTarget {
  const { atSeq, eventSeq, retractedUserMessageId } = request;
  const isSeq = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;
  const given = [atSeq, eventSeq, retractedUserMessageId].filter((value) => value !== undefined);
  if (given.length !== 1) {
    throw new TypeError(
      "sessionEdit/rewind 要 atSeq（裸截断）/ eventSeq（撤回这条消息）/ retractedUserMessageId（按消息身份撤回）恰好给一个",
    );
  }
  if (atSeq !== undefined && isSeq(atSeq)) return { atSeq };
  if (eventSeq !== undefined && isSeq(eventSeq)) return { eventSeq };
  if (typeof retractedUserMessageId === "string" && retractedUserMessageId !== "") {
    return { retractedUserMessageId };
  }
  throw new TypeError(
    "sessionEdit/rewind 的 atSeq / eventSeq 必须是非负安全整数，消息身份必须是非空字符串",
  );
}

// 被撤回那条消息的内容：动作只带消息身份，界面手里没有内容，重放与回填都要的这一份由这里交出去。
// 目标不是 `user/message`（`turn/start` / 入队输入当锚点）时没有消息可回填，返回 `undefined`。
function retractedOf(
  events: readonly SessionEvent[],
  eventSeq: number,
): { readonly text: string; readonly content: readonly unknown[] } | undefined {
  const target = events.find((event) => event.seq === eventSeq);
  // 轮首退化（目标不是消息）：内容取这一轮已提交的输入（`agent/inbox/spliced` 的插入项）。
  if (target === undefined || target.type !== "user/message")
    return pendingInputOf(events, eventSeq);
  const content: readonly unknown[] = target.data.content;
  const text = content
    .filter((block): block is { readonly type: "text"; readonly text: string } => {
      return (
        typeof block === "object" &&
        block !== null &&
        Reflect.get(block, "type") === "text" &&
        typeof Reflect.get(block, "text") === "string"
      );
    })
    .map((block) => block.text)
    .join("\n\n");
  return { text, content };
}

// 重放的内容投不投得回 wire：投不回就抛域码，一行日志都不动（调用点在截断之前）。
//
// 判据只有一处（`toPromptParts`）：浏览器半投递时走同一份映射。带附件时它必抛——日志里的附件是引用，
// 而 `prompt` 只收 base64 图片或上传回执。
function assertReplayable(content: readonly unknown[]): void {
  // 逐块走一遍映射只为触发它的判据：返回值（要交的 prompt 内容）在宿主这一侧用不上，投递在浏览器半。
  toPromptParts(content);
}
// 消息身份 → 它自己那条事件的 seq。只认 `user/message`。
//
// **消息没落盘时退回本轮轮首**：上游界面把「已经提交、但这一轮在 step 之前就结束了」的输入也渲染成用户消息
// （工作目录不存在这类准入失败就是这样），那条输入只在 `agent/inbox/spliced` 里，日志里没有它的 `user/message`，
// 按身份当然找不到。这时撤的其实是**这一轮的输入**：切点按轮首算（那条 inbox 事件因此落在重放区间里被丢掉），
// 重放内容从 inbox 的插入项里取（见 `pendingInputOf`）。
function seqOfMessage(events: readonly SessionEvent[], messageId: string): number {
  const found = events.find(
    (event) => event.type === "user/message" && String(event.data.id) === messageId,
  );
  if (found !== undefined) return found.seq;
  const pending = pendingTurnOf(events);
  if (pending !== undefined) return pending;
  throw new SessionStoreError(
    "SESSION_EDIT_TARGET_NOT_FOUND",
    "message " +
      messageId +
      " is not in this session's log, and no turn is waiting to start a step",
  );
}

// 这一轮「输入已提交、还没进 step」的轮首：最近一个 `turn/start`，它之后没有 `step/start`。
// 失败的轮（准入失败）就是这个形状；正常轮次走不到这里。
function pendingTurnOf(events: readonly SessionEvent[]): number | undefined {
  const last = events.filter((event) => event.type === "turn/start").at(-1);
  if (last === undefined) return undefined;
  const stepped = events.some((event) => event.seq > last.seq && event.type === "step/start");
  return stepped ? undefined : last.seq;
}

// 这一轮已提交输入的**内容**（`agent/inbox/spliced` 的插入项，取最后一条非空插入）。
// 用于「消息没落盘」时的回填与重放：界面手里没有内容，日志里只有这一份。
function pendingInputOf(
  events: readonly SessionEvent[],
  turnStart: number,
): { readonly text: string; readonly content: readonly unknown[] } | undefined {
  const nextEnd = events.find((event) => event.seq > turnStart && event.type === "turn/end");
  let found: readonly unknown[] | undefined;
  for (const event of events) {
    if (nextEnd !== undefined && event.seq >= nextEnd.seq) break;
    if (event.type !== "agent/inbox/spliced") continue;
    const inserted = Reflect.get(event.data, "inserted");
    if (!Array.isArray(inserted)) continue;
    for (const item of inserted) {
      const content =
        typeof item === "object" && item !== null ? Reflect.get(item, "content") : undefined;
      if (Array.isArray(content) && content.length > 0) found = content;
    }
  }
  if (found === undefined) return undefined;
  const texts = found
    .map((block) =>
      typeof block === "object" && block !== null && typeof Reflect.get(block, "text") === "string"
        ? String(Reflect.get(block, "text"))
        : "",
    )
    .filter((value) => value !== "");
  return { text: texts.join("\n\n"), content: found };
}
