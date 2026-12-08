// 从**已读出的日志**造一个 detached（不进存储、只读）会话。
//
// 上游 0.2.3 把 `Session.create(id, events, header, inherited, projections, baseSeq)` 换成数据面构造：
// 日志先过 `checkSessionLog` 的同一套不变量（seq 连续、事件可序列化），再折成数组实现，最后 `fromData`。
// 这条路的唯一用途是**回放校验与投影折叠**（观察缓存要它、查询要它判「坏日志」）——不是造会话给装配用。
//
// 压缩段的起点（`baseSeq`）不再能交给 Session：窗口构造随那个参数一起下线，重做记在
// `packages/agent/.agents/debts/` 的 `foldSurface`/baseSeq 那条债里；调用方传**压缩点之后**的日志。
import { ArraySessionData, Session, checkSessionLog } from "@morlay/dsh-session";
import type { Sessions, SessionEvent, SessionHeader, SessionLogOffset } from "@morlay/dsh-session/contract";

/**
 * 造一个 detached 会话。
 * @param header - 会话头（`SessionHeader`，含 id）。
 * @param events - 已经按压缩点切好的日志（seq 必须从 0 连续）。
 * @param inheritedEventCount - 继承切点（继承自父会话的事件数）。
 * @param projections - 消息投影解释器（store 登记的那一份，`ctx.sessions.messageProjections`）；
 *   省略时不要投影——日志里有需要投影的事件（如 `image/offload`）会在构造时被拒。
 * @returns 只读会话（未进 `sessions` 目录）。
 */
export function detachedSessionOf(
  header: SessionHeader,
  events: readonly SessionEvent[],
  inheritedEventCount: SessionLogOffset,
  projections?: Sessions["messageProjections"],
): Session {
  const log = checkSessionLog(header.id, header, events, inheritedEventCount, "detached");
  return Session.fromData(new ArraySessionData(log), {
    mode: "create",
    ...(projections === undefined ? {} : { projections }),
  });
}
