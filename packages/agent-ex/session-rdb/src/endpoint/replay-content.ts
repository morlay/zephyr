// 重放一条用户消息时**投回 wire** 的那一步：内容块 → `prompt` 的内容。
//
// 为什么住在端点面：这条判据要跑**两次**，而且两处必须是同一份——
//   ① 宿主（`server/session-edit.endpoint.ts`）在**截断之前**判一次：投不回去就拒绝，日志一行不动；
//   ② 浏览器半（`ui/session-editor/session-editor.store.ts`）在投递时按同一份映射交 prompt。
// 两处各写一份就会漂：一处判「能放」、另一处抛「放不了」，而中间隔着的是一次**不可逆的截断**
// （真机事故：点了重试，那条消息连同它的附件一起被软删了）。
//
// 判据本身：`prompt` 只收 base64 图片或上传回执，而日志里的附件是**引用**（`sha256:` 的内容寻址 id），
// 投不回去。所以这里**大声抛码**，不静默丢——丢掉的话重放的那一轮少一张图，用户看不出来。
import type { PromptContentPart } from "@morlay/dsh-session/endpoint";
import { SessionStoreError } from "@morlay/session-rdb/contract";

const IMAGE = "image";
const FILE = "file";

/**
 * 重放一条内容块时**真正要读的那两格**：`type`，以及 text 块的 `text`。
 *
 * 声明成这个面而不是上游的块联合：那块联合是**可合并扩展**的（别的插件能加新块），而重放只按 `type`
 * 分派——把入参收窄成契约里那几个已知块，等于让「未知块」在类型上根本进不来，而那条分支正是要报出来的。
 */
export interface ReplayableContentBlock {
  readonly type: string;
  /** 文本块的正文；别的块没有这一格（{@link toPromptParts} 只在 `type === "text"` 读它）。 */
  readonly text?: string | undefined;
}

/**
 * 用户消息的内容块 -> wire 的 prompt 内容。
 *
 * 只有 `text` 能原样重放：附件在日志里是**引用**（`attachment`），而 `prompt` 只收 base64 图片或上传回执。
 * 其余块类型是**上游违约**（用户消息只会有这三种），同样抛而不兜底。
 * @param content - 这条用户消息的内容块（形状来自 wire 与日志，逐字段判，不在这里断言）。
 * @returns prompt 的内容数组（与入参同序）。
 * @throws `SESSION_EDITOR_UNREPLAYABLE`：带附件，或出现非用户块。
 */
export function toPromptParts(content: readonly unknown[]): PromptContentPart[] {
  return content.map((raw) => {
    if (typeof raw !== "object" || raw === null) {
      throw new SessionStoreError("SESSION_EDITOR_UNREPLAYABLE", "用户消息里有不是对象的内容块");
    }
    const block: ReplayableContentBlock = {
      type: typeof Reflect.get(raw, "type") === "string" ? String(Reflect.get(raw, "type")) : "",
      text:
        typeof Reflect.get(raw, "text") === "string" ? String(Reflect.get(raw, "text")) : undefined,
    };
    if (block.type === "text" && block.text !== undefined)
      return { type: "text", text: block.text };
    if (block.type === IMAGE || block.type === FILE) {
      throw new SessionStoreError(
        "SESSION_EDITOR_UNREPLAYABLE",
        `用户消息里的附件重放不了：${block.type}（日志里是引用，prompt 只收 base64 / 上传回执）`,
      );
    }
    throw new SessionStoreError(
      "SESSION_EDITOR_UNREPLAYABLE",
      `用户消息里有不可提交的内容块：${block.type}`,
    );
  });
}

/**
 * 这条内容里有几个附件块（`image` / `file`）。
 *
 * 与 {@link toPromptParts} 不是同一件事：那边回答「能不能投回 wire」，这里回答「这条消息带不带附件」。
 * 编辑（撤回并回填）不重放，但附件也回填不进输入框（上游草稿位只存文本），界面要据此说清这件事。
 * @param content - 这条用户消息的内容块。
 * @returns 附件块个数。
 */
export function attachmentCountOf(content: readonly unknown[]): number {
  let count = 0;
  for (const raw of content) {
    if (typeof raw !== "object" || raw === null) continue;
    const type = Reflect.get(raw, "type");
    if (type === IMAGE || type === FILE) count += 1;
  }
  return count;
}
