// 上游 `conversation` 服务的读口。名字归上游 `ConversationController`：它在 `ui-conversation` 那一行的
// `apply` 里 `ctx.plugin(ConversationController, …)` 自己注册（`super(ctx, "conversation")`）。
//
// **本仓不立同名契约行**：装配器在**构造期**就对非适配行 `provide(名字, 实例)`。一条 `conversation` 的
// 纯实现行会把这个名字占掉，上游控制器随后整行失败（`service "conversation" has been registered at
// <root>`），`ctx.get("conversation")` 只剩那张窄面——上游 composer 的 inject 读
// `conversation.fileUploads` 得到 `undefined`，渲染器把它当 WeakMap key，报在离装配点很远的
// `scoped-slots.tsx`（真机症状：`Invalid value used as weak map key`）。
//
// 装配顺序：`ctx.get` 不进依赖图，所以消费者要 `inject(UiConversation)`（发布它的那一行）——那是
// 「这一行已经 apply 过」的唯一可见边。
import type { ConversationClient } from "@morlay/dsh-conversation/contract";
import type { Context } from "@morlay/zephyr";

/** 契约之外、本仓真会读到的两个成员（判「这个名字上是真控制器」用，不判实现细节）。 */
interface ControllerMembers {
  /** composer 的 inject 直接把它当 observable 源（拖入/粘贴的上传进度）。 */
  readonly fileUploads: { getSnapshot(): unknown };
  /** 拖入文件时把 `File` 暂存成草案（`addFiles` 那条路）。 */
  createDrafts(...args: never[]): unknown;
}

/**
 * 上游 `conversation` 控制器的读口。
 * @param ctx - 行 ctx。
 * @returns 控制器（按生成物契约的类型看）。
 * @throws 这个名字上没有控制器（空壳 / 未装配 / 被同名行占掉）。
 */
export function conversationControllerOf(ctx: Context): ConversationClient {
  const value: unknown = ctx.get("conversation");
  if (!isConversationController(value)) {
    throw new Error(
      "conversation 服务不是上游控制器（读不到 fileUploads / createDrafts / send）：" +
        "装配里要么没有 ui-conversation 那一行，要么有别的行按同一个名字注册了自己的面——" +
        '后者会把上游 `ConversationController` 挤掉（`service "conversation" has been registered`）。',
    );
  }
  return value;
}

/**
 * 判据：值是不是上游控制器。契约成员之外，再看两个**本仓真会读**的成员——它们缺失时下游报的是
 * `undefined` 当 observable 源用，离这里很远。
 * @param value - `ctx.get("conversation")` 的返回值。
 * @returns 能不能当控制器用。
 */
function isConversationController(value: unknown): value is ConversationClient & ControllerMembers {
  if (typeof value !== "object" || value === null) return false;
  if (typeof Reflect.get(value, "send") !== "function") return false;
  if (typeof Reflect.get(value, "cancel") !== "function") return false;
  if (typeof Reflect.get(value, "createDrafts") !== "function") return false;
  const uploads: unknown = Reflect.get(value, "fileUploads");
  return isObservableSource(uploads);
}

/**
 * 判据：值是不是 observable 源（`getSnapshot` 是函数）。
 * @param value - 候选值。
 * @returns 是 observable 源为 `true`。
 */
function isObservableSource(value: unknown): value is { getSnapshot(): unknown } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "getSnapshot") === "function"
  );
}
