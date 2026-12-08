import { provide } from "@morlay/zephyr";
import { SessionTitleLlm } from "@morlay/dsh-conversation";

/**
 * 首条提示的 LLM 标题行：默认配置在实现类里，装配面可 `configure` 覆盖。
 *
 * **包内自用**：只被 `provideConversationServer()` 组合，不从 `./server` 转出。
 */
export const provideSessionTitleLlm = provide([SessionTitleLlm]);
