import { provide } from "@morlay/zephyr";
import { SessionTitleDefault } from "@morlay/dsh-conversation";

/**
 * 标题服务：默认预算在实现类里，装配面可 `configure` 覆盖。
 *
 * **包内自用**：只被 `provideConversationServer()` 组合，不从 `./server` 转出。
 */
export const provideSessionTitle = provide([SessionTitleDefault]);
