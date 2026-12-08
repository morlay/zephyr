import { provide } from "@morlay/zephyr";
import { DeliverablesHostDefault, WorkspaceChangesDefault } from "@morlay/dsh-conversation";

// 两行属于一个面：数据源（`workspaceChanges`）在前，路由在后（路由的 `onInit` 要读它）。
//
// **包内自用**：只被 `provideConversationServer()` 组合，不从 `./server` 转出（装配面看不到它）。
export const provideDeliverables = provide([WorkspaceChangesDefault, DeliverablesHostDefault]);
