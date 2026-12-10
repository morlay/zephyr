// **手写契约的转出口**（人维护，不在生成清单里）。
//
// 对话域交生成器时（M5），生成不出来的东西按「为什么它不能进生成物」分类住在这里。
// **别把新东西随手塞进来**：先回答「上游有没有服务、生成器为什么不产」，写不出理由就是该回去修生成器。
//
// 一、**改引生成物的名字兼容转出**（`uiConversation` / `inputTriggers` / `uiSession` / `uiWorkspace`）：
//   这四个上游行是 `super(ctx, "uiConversation")` 按名发布的，本仓 bundle 的 `inject: string[]` 按这个名字等、
//   装配期 `adoptNamedServices` 按「名字 → 令牌」查表补。生成器现在两侧都写 `@Injectable({ name })`，
//   注册名一样、成员面一样（四个都是空令牌，上游那些服务没有公开成员），所以手写的那三份删掉。
//   生成器照上游给的名字叫 `XxxClient`，而本包公开面一直叫 `Xxx`（包外按这个名字注入），转发时改回旧名。
//   **不要再定义一份成员表**：两份定义 = 两个令牌身份，跨包按令牌注入就找不到。
//   附带：`uiSessionStatus`（注册名 `uiSession.sessionStatus`）是上游 `uiSession` 的**子服务**，
//   `clientServices` 里没有它的条目——上游压根没有这个 Context 服务，投影不出来。
//
// 二、**词汇面 / 跨包转出**：
//   - `conversation-client.contract.ts`：对话界面的 client 词汇（上游 `ui-chat` / `ui-conversation` 的 `/client` 面）。
//     生成器只投影**服务**，词汇不产；从包根取会把上游运行时拖进浏览器闭包，所以按 `/client` 子路径转出。
//   - `session-controller.contract.ts`：**跨包转出**（`@morlay/dsh-session/endpoint` 的端点合同 + 它的 5 个词汇）。
//     那一面还是手写的；本包只做转发，下游的 `@morlay/dsh-conversation/contract` 公开面因此不动。
//
// 末段是**原先内联在 `index.ts` 里的转出**（`export { … } from "./session-controller.contract.ts"`）：
// 生成器重写 `index.ts` 时只保留 `export * from "./x.ts"` 形态，内联转出会整段丢——搬进来才活得过任意次生成
// （缺陷记在 `devpackages/contract-generator/.agents/debts/20261207-契约面index的内联转出会丢.md`）。
export * from "./conversation-client.contract.ts";
export { InputTriggersClient as InputTriggers } from "../input-triggers.contract.client.ts";
export * from "./session-controller.contract.ts";
export * from "./session-live-logs.contract.ts";
export { UiConversationClient as UiConversation } from "../ui-conversation.contract.client.ts";
export * from "./ui-session-status.contract.ts";
export { UiSessionClient as UiSession } from "../ui-session.contract.client.ts";
export { UiWorkspaceClient as UiWorkspace } from "../ui-workspace.contract.client.ts";
