// 造一条 user 消息：上游 `createUserMessage` 的本仓出口。
//
// 为什么不直接 `export { createUserMessage } from "@deepseek-ai/dsh-llm"`：上游那个泛型只认
// `MessageSourceMap`（合并点在**上游包**上：每个生产者在自己的包里 `declare module "@deepseek-ai/dsh-llm"`）。
// 本仓扩展层既不引上游、也不许往别人的接口里合并成员（`zephyr-types/no-module-augmentation`），
// 它的 source kind 上不了上游那张表。这里把 `source` 放宽成契约面的 `UserMessageSource`（带 `kind` 的形状）：
// 扩展层在自己文件里声明 source 的形状、直接传进来；运行时仍是同一个上游函数（它不校验 source）。
import { createUserMessage as createUpstreamUserMessage } from "@deepseek-ai/dsh-llm";
import type {
  ContentBlock,
  MessageSource,
  UserMessage,
  UserMessageSource,
} from "@morlay/dsh-agent/contract";

/** 造一条 user 消息的入参：与上游同名同形，`source` 是契约面的 `UserMessageSource`。 */
export interface NewUserMessageInput {
  readonly content: readonly ContentBlock[];
  readonly source: UserMessageSource;
}

/**
 * `source` 的形状守卫：上游 `MessageSourceMap` 是**类型表**（merge-extensible，运行期没有字段要求），
 * 能判的只有每个成员都有的 `kind` 字符串。这里只做「把 `UserMessageSource` 交回上游那张封闭表」的
 * 形状转换，不做业务校验（`kind` 的取值不在这里判，消费方按自己的词表分发）。
 * @param value - 本仓的 source 形状。
 * @returns 有字符串 `kind` 时为 `true`。
 */
function isMessageSource(value: UserMessageSource): value is MessageSource {
  return typeof Reflect.get(value, "kind") === "string";
}

/**
 * 造一条带新 id 的 user 消息并冻结（与上游 `createUserMessage` 同一实现）。
 * @param input - 内容块与 source（`source` 只需带 `kind`，不必在上游 `MessageSourceMap` 里）。
 * @returns 冻结的 user 消息（带 id 与 role）。
 * @throws TypeError source 没有字符串 `kind` 时（绕过类型的调用；正常调用走不到）。
 */
export function createUserMessage<T extends NewUserMessageInput>(
  input: T & { readonly id?: never; readonly role?: never },
): T & Pick<UserMessage, "id" | "role"> {
  const { source } = input;
  if (!isMessageSource(source)) {
    throw new TypeError("dsh-agent: user 消息的 source 缺少字符串 kind（createUserMessage）");
  }
  return createUpstreamUserMessage({ ...input, source });
}
