// user 消息 `source` 的**窄面**：上游 `MessageSource` 或本仓生产者自己声明的 kind。
//
// 为什么不合并上游 `MessageSourceMap`：那张表的合并点在**上游包**上（每个生产者在自己的包里
// `declare module "@deepseek-ai/dsh-llm"` 加自己的 kind），而扩展层不引上游，也不许往别人的接口里
// 合并成员（`zephyr-types/no-module-augmentation`）。所以能力层把「能造 user 消息的 source」写成
// 一个只有 `kind` 的形状：扩展层在自己文件里声明 source 的形状，直接传给 `createUserMessage`。
export type UserMessageSource = { readonly kind: string };
