// 用户消息的内容块 → wire 的 `prompt` 内容：**重放那一支唯一的映射**（编辑 / 重试截断之后投回去的就是它）。
//
// 输入走 wire 的 `prompt(PromptContentPart[])`：浏览器能提交的只有这一种（宿主侧 `agent.followup` 那一面不开放）。
//
// **不替上游负责**：`create` 不回滚、投影读到什么、预设怎么选，都是上游的事；这一层只做一次形状映射，
// 并让「重放不了的内容」当场大声说出来（见 `toPromptParts`）。
import type { UserMessageNode } from "@morlay/dsh-conversation/contract";
import type { PromptContentPart } from "@morlay/dsh-session/endpoint";

/**
 * 一条用户消息的内容块：就是插槽给的那份（用户能发的三种：`text` / `image` / `file`）。
 *
 * 从消息面取而不是自己声明一份：形状的 home 在上游契约里，抄一遍只会多一处会漂的声明。
 */
export type MessageContentBlock = UserMessageNode["content"][number];

/**
 * 重放一条内容块时**真正要读的那两格**：`type`，以及 text 块的 `text`。
 *
 * 声明成这个面而不是 `MessageContentBlock`：这块联合是**可合并扩展**的（别的插件能加新块），而重放只按
 * `type` 分派——把入参收窄成契约里那几个已知块，等于让「未知块」在类型上根本进不来，
 * 而那条分支正是要大声报出来的（用户消息里出现非用户块）。
 */
export interface ReplayableContentBlock {
  readonly type: string;
  /** 文本块的正文；别的块没有这一格（`toPromptParts` 只在 `type === "text"` 读它）。 */
  readonly text?: string | undefined;
}

/**
 * 用户消息的内容块 -> wire 的 prompt 内容。
 *
 * 只有 `text` 能原样重放：附件在日志里是**引用**（`attachment`），而 `prompt` 只收 base64 图片或
 * 上传回执，所以带附件的消息重放不了 —— 大声说清，不静默丢掉（丢掉的话重放的那一轮就少一张图，
 * 而用户看不出来）。其余块类型是**上游违约**（用户消息只会有这三种），同样抛而不兜底。
 * @param content - 这条用户消息的内容块。
 * @returns prompt 的内容数组。
 * @throws 带附件（重放不了）或出现非用户块（上游违约）。
 */
export function toPromptParts(content: readonly unknown[]): PromptContentPart[] {
  return content.map((raw) => {
    // 入参来自 wire（宿主交回的日志内容）：逐字段判形状，不在这里断言成某个契约块。
    if (typeof raw !== "object" || raw === null) {
      throw new Error("用户消息里有不是对象的内容块");
    }
    const block: ReplayableContentBlock = {
      type: typeof Reflect.get(raw, "type") === "string" ? String(Reflect.get(raw, "type")) : "",
      text: typeof Reflect.get(raw, "text") === "string" ? String(Reflect.get(raw, "text")) : undefined,
    };
    if (block.type === "text" && block.text !== undefined) return { type: "text", text: block.text };
    if (block.type === "image" || block.type === "file") {
      throw new Error(
        `用户消息里的附件重放不了：${block.type}（日志里是引用，prompt 只收 base64 / 上传回执）`,
      );
    }
    // 内容块联合是**可合并扩展**的（别的插件能加新块）：落到这里的既不是文本也不是附件，
    // 一律大声说清——静默丢掉的话重放的那一轮会少一块，而用户看不出来。
    throw new Error(`用户消息里有不可提交的内容块：${block.type}`);
  });
}
