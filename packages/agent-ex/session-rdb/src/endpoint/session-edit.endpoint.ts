// `sessionEdit` 组：**就地截断（rewind）**的 wire 面。
//
// 为什么不塞进 `sessionAdmin`：那边是运维动作的家（整理 / 导入导出 / 删除）。就地截断是**编辑语义**的写动作，
// 而且上游 `SessionHandle.append` 字面写着 committed events are never rewritten——它是实现方的额外能力，
// 只能活在自己的组里（框架层红线④：额外能力另立契约）。
//
// 契约见 `.agents/designs/20261209-会话日志、派生与继承.md` 的「端点契约」一节。
import {
  RemoteGroup,
  RemoteMethod,
  remoteDescriptorsOf,
  type RemoteResultWire,
} from "@morlay/zephyr-app/contract";
import type { RewindOutcome } from "@morlay/session-rdb/contract";

// 一次截断的请求。
export interface SessionRewindRequest {
  readonly sessionId: string;
  /** 保留 `[0, atSeq)`，软删 `[atSeq, head]`。**不含**切点（与 fork 的 `atSeq` 相反）。 */
  readonly atSeq: number;
  /** 恢复：把最近一批软删的行还回来（seq 已被新事件占用则拒绝）。 */
  readonly restore?: boolean;
}

// 一次截断的结果：与写口同一份形状（端点与能力面不各写一份）。
export type SessionRewindValue = RewindOutcome;

// `sessionEdit` 组：只一个方法 `rewind`。
//
// `loadTypertRemote` 从**契约类自己**编 descriptor（本包没有上游产物可比）：写错这一行会让
// 「契约方法集 == 描述符集合」那条判据静默失效。
@RemoteGroup({
  name: "sessionEdit",
  loadTypertRemote: async () => remoteDescriptorsOf(SessionEditEndpoint),
})
export class SessionEditEndpoint {
  /**
   * 就地截断 / 恢复。
   * @param request - 会话、切点与是否恢复。
   * @returns 配平之后的保留条数与连带修剪的会话。
   */
  @RemoteMethod()
  async rewind(_request: SessionRewindRequest): Promise<RemoteResultWire<SessionRewindValue>> {
    throw new Error("sessionEdit/rewind：契约类未实现（宿主侧要在子类里实现它）");
  }
}
