// 会话编辑的动作面：消息渲染行经 slot 的 inject 面拿到这几个动作与它们的文案。
//
// 它是**浏览器半的契约**（进程内、非 wire）：页面只见动作，wire 细节在 `session-editor.store.ts`。
//
// 编辑 / 重试的锚点是**消息身份**（`node.data.messageId`）：切点、重放范围与闭合都由宿主从日志算，
// 浏览器半没有「本轮第几条用户消息」这个事实，重算就会与库里漂（设计：编辑动作的切点与重放）。
// 消息身份也是上游 `RewindRequest.retractedUserMessageId` 的锚点——两套界面因此**用同一种说法**，
// 事件 seq 只在拿不到身份时兜底（见 {@link MessageAnchor}）。
// 分叉仍报边界 seq（它的语义是「复制到某个闭合边界」），由 store 调上游 `fork`。
import type { SessionEditorTranslate } from "./locales.ts";

/**
 * 编辑动作的锚点：消息身份（首选，与上游 `retractedUserMessageId` 同一个说法），或消息自身的 seq（兜底）。
 *
 * 为什么两者都要：消息身份是**语义**锚点（界面只知道这个），事件 seq 是**存储**锚点；后者在不带身份的行
 * （`steering` 等）上仍然可用。宿主按身份找 seq，两种说法走同一条切点算法。
 */
export type MessageAnchor = { readonly messageId: string } | { readonly eventSeq: number };

// 属性式函数类型而非方法签名：这几个动作要被渲染面解构后直接调用，没有 `this` 可言。
export interface SessionEditorFace {
  /**
   * 重试这条消息：**就地截断**到宿主算出的切点，再把这条用户输入重放进去（不派生、不归档）。
   * @param anchor - 这条消息的锚点（身份优先，seq 兜底）。
   * @param replay - 这条用户消息的内容（`node.data.content`）。
   * @returns 是否已生效。
   */
  retry: (anchor: MessageAnchor) => Promise<boolean>;
  /**
   * 撤回这条消息：与 {@link retry} **同一个请求形状**（同一份截断），区别只是原文回填输入框、不投递。
   * @param texts - 这条消息的全部文本块（按原顺序）。
   * @param anchor - 这条消息的锚点（身份优先，seq 兜底）。
   * @returns 是否已生效。
   */
  recall: (anchor: MessageAnchor) => Promise<boolean>;
  /** 从某条消息分叉：复制它之前的会话内容成新会话，原会话不动。 */
  fork: (atSeq: number) => Promise<boolean>;
  /**
   * 最近一次动作失败的可读文案（成功时 `undefined`）。
   *
   * **不吞码**：`code` 是域码（`SESSION_REWIND_IN_PREFIX` 等），`message` 是按码本地化的文案；
   * 渲染面只显示文案，诊断看码。
   */
  lastFailure: () => { readonly code: string; readonly message: string } | undefined;
  /**
   * 最近一次动作**生效了**但还要补一句话的提示（下一次动作开始时清空）。
   *
   * 今天只有一处：编辑撤回的消息带附件——附件回填不进输入框（上游草稿位只存文本）。撤回照旧生效，
   * 但这件事不能静默：不说的话用户改完重发，图就不见了（附件对象在库里没删，重新附加即可）。
   */
  lastNotice: () => string | undefined;
  /** 动作行的文案：字典归本包（`locales.ts`），渲染面不写中文。 */
  editorT: SessionEditorTranslate;
}
