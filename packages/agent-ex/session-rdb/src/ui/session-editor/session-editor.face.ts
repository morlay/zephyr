// 会话编辑的动作面：消息渲染行经 slot 的 inject 面拿到这几个动作与它们的文案。
//
// 它是**浏览器半的契约**（进程内、非 wire）：页面只见动作，wire 细节在 `session-editor.store.ts`。
//
// 编辑 / 重试的锚点是**这条消息自身**的 seq（`node.data.seq`）：切点、重放范围与闭合都由宿主从日志算，
// 浏览器半没有「本轮第几条用户消息」这个事实，重算就会与库里漂（设计：编辑动作的切点与重放）。
// 分叉仍报边界 seq（它的语义是「复制到某个闭合边界」），由 store 调上游 `fork`。
import type { SessionEditorTranslate } from "./locales.ts";
import type { MessageContentBlock } from "./session-editor.prompt-content.ts";

// 属性式函数类型而非方法签名：这几个动作要被渲染面解构后直接调用，没有 `this` 可言。
export interface SessionEditorFace {
  /**
   * 重试这条消息：**就地截断**到宿主算出的切点，再把这条用户输入重放进去（不派生、不归档）。
   * @param eventSeq - 这条消息**自身**的 seq（`node.data.seq`）。
   * @param replay - 这条用户消息的内容（`node.data.content`）。
   * @returns 是否已生效。
   */
  retry: (eventSeq: number, replay: readonly MessageContentBlock[]) => Promise<boolean>;
  /**
   * 撤回这条消息：与 {@link retry} **同一个请求形状**（同一份截断），区别只是原文回填输入框、不投递。
   * @param texts - 这条消息的全部文本块（按原顺序）。
   * @param eventSeq - 这条消息自身的 seq。
   * @returns 是否已生效。
   */
  recall: (texts: readonly string[], eventSeq: number) => Promise<boolean>;
  /** 从某条消息分叉：复制它之前的对话成新会话，原会话不动。 */
  fork: (atSeq: number) => Promise<boolean>;
  /**
   * 最近一次动作失败的可读文案（成功时 `undefined`）。
   *
   * **不吞码**：`code` 是域码（`SESSION_REWIND_IN_PREFIX` 等），`message` 是按码本地化的文案；
   * 渲染面只显示文案，诊断看码。
   */
  lastFailure: () => { readonly code: string; readonly message: string } | undefined;
  /** 动作行的文案：字典归本包（`locales.ts`），渲染面不写中文。 */
  editorT: SessionEditorTranslate;
}
