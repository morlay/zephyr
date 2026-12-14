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
  readonly atSeq?: number;
  /**
   * 撤回这条消息（消息自身的 seq，见 `MessageNode.seq`）。
   *
   * 给了它，切点、重放范围与闭合都由宿主从日志算（设计：编辑动作的切点与重放）；客户端不再算 `turnStartSeq`。
   * 与 `atSeq` **恰好给一个**。
   */
  readonly eventSeq?: number;
  /**
   * 撤回这条**消息**（消息身份，上游 `user/message` 的 `data.id`）。
   *
   * 与 `eventSeq` 同一个意思的另一种说法：上游的重试/撤回面（`client-ui-rewind` 的
   * `RewindRequest.retractedUserMessageId`）只知道消息身份、不知道事件 seq，界面拿到的也是消息身份。
   * 宿主按它在日志里找出那条消息自己的 seq，再走同一条切点算法——两套界面的锚点因此统一到「消息身份」。
   * 与 `atSeq` / `eventSeq` 三者恰好给一个。
   */
  readonly retractedUserMessageId?: string;
  /**
   * 这次动作要不要把内容**重放**回会话（重试那一支）。缺省不重放（编辑：原文只回填输入框）。
   *
   * 宿主据此把「重放不了」判在**截断之前**：日志里的附件是引用（`sha256:` 内容寻址），而 wire 的 `prompt`
   * 只收 base64 图片或上传回执——带附件的消息重放不了。判在截断之后的话，那条消息连附件一起被软删：
   * 用户点了「重试」，看到的却是「会话已撤回，但收尾失败」，原文也不在输入框里（真机事故）。
   * 与 `atSeq` / `eventSeq` / `retractedUserMessageId` 不互斥：它说的是**收尾**，不是切点。
   */
  readonly replay?: boolean;
  /** 恢复：把最近一批软删的行还回来（seq 已被新事件占用则拒绝）。 */
  readonly restore?: boolean;
}

// 一次截断的结果：与写口同一份形状（端点与能力面不各写一份）。
export type SessionRewindValue = RewindOutcome & {
  /**
   * 被撤回的那条消息本身（宿主从日志里取）。
   *
   * 为什么由宿主给：动作只带**消息身份**（`conversation.chat.user-actions` 的 owner props 就这一个字段），
   * 界面手里没有内容——重放（重试）与回填（编辑）要的那份内容因此只能由读到日志的一侧交出来。
   */
  readonly retracted?: RetractedMessage;
};

/** 被撤回的那条消息：文本与原始内容块。 */
export interface RetractedMessage {
  /** 全部文本块按原顺序以空行拼接（编辑：回填输入框）。 */
  readonly text: string;
  /** 原始内容块（重试：原样重放；形状由消费方逐字段校验，不在这里断言）。 */
  readonly content: readonly unknown[];
}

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
   *
   * 三种形态：`atSeq` 是裸截断（切点由调用方算），`eventSeq` 是撤回这条消息（切点、重放范围与闭合
   * 由宿主从日志算，截断之后把后缀写回同一个会话），`restore` 是把最近一批软删的行还回来。
   * `atSeq` 与 `eventSeq` 恰好给一个。
   * @param request - 会话、切点（或目标消息）与是否恢复。
   * @returns 配平之后的保留条数、连带修剪的会话、保留段最后一个 turn 与写回条数。
   */
  @RemoteMethod()
  async rewind(_request: SessionRewindRequest): Promise<RemoteResultWire<SessionRewindValue>> {
    throw new Error("sessionEdit/rewind：契约类未实现（宿主侧要在子类里实现它）");
  }
}
