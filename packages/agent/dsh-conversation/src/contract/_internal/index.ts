// **手写契约的转出口**（人维护，不在生成清单里）。
//
// 对话域交生成器时（M5），生成不出来的东西按「为什么它不能进生成物」分四类住在这里。
// **别把新东西随手塞进来**：先回答「上游有没有服务、生成器为什么不产」，写不出理由就是该回去修生成器。
//
// 一、**client 侧要注册名**（`uiWorkspace` / `uiConversation` / `inputTriggers` / `uiSession`）：
//   上游那些行是 `super(ctx, "uiWorkspace")` 按名发布的，本仓 bundle 的 `inject: string[]` 按这个名字等、
//   装配期 `adoptNamedServices` 是「名字 → 令牌」查表补。**生成器那一半已经修好**（`render.ts` 两侧都写
//   `@Injectable({ name })`）；还差的一步是装配侧回归——`adoptNamedServices` 与行注册会不会因为令牌
//   有了名字而打架。在那之前这四条仍 `noContract` + 手写在这里，销账条件见债
//   `20261209-client侧契约没有注册名.md`。
//   附带：`uiSessionStatus`（注册名 `uiSession.sessionStatus`）是上游 `uiSession` 的**子服务**，
//   `clientServices` 里没有它的条目——上游压根没有这个 Context 服务，投影不出来。
//
// 二、**owner 不在本包**（`api-session.contract.ts` 里的 `sessionController` / `sessionFileReferences` /
//   `sessionSkillCatalog`）：三个服务的上游是 `@deepseek-ai/dsh-api-session-controller`，它在 `DOMAINS` 里归
//   `@morlay/dsh-session`（生成物在那边：`SessionController`(27) / `SessionFileReferences`(1) / `SessionSkillCatalog`(1)，
//   端点面也在那边）。这里留着是历史错位：本仓的 `fromCordis` 还按「28 成员含 `typertRemote`」的旧形态用它。
//   搬回会话域要连消费方（`server/api-session.provide.ts` 等）一起改，归下一次会话域收口。
//
// 三、**上游有类型、没有服务**（`api-session.contract.ts` 的 `sessionMediaReferences`）：上游那个包是
//   **对象插件**（`{ inject, apply }`），挂载后只注册一条 `/api/file` 路由、不发布任何服务，清单里没有它的
//   `contextServices` 条目。契约写成**空类**只为让 `fromCordis(契约, 实现)` 的双参形态保持统一。
//
// 四、**词汇面 / 跨包转出**：
//   - `conversation-client.contract.ts`：对话界面的 client 词汇（上游 `ui-chat` / `ui-conversation` 的 `/client` 面）。
//     生成器只投影**服务**，词汇不产；从包根取会把上游运行时拖进浏览器闭包，所以按 `/client` 子路径转出。
//   - `session-controller.contract.ts`：**跨包转出**（`@morlay/dsh-session/endpoint` 的端点合同 + 它的 5 个词汇）。
//     那一面还是手写的；本包只做转发，下游的 `@morlay/dsh-conversation/contract` 公开面因此不动。
//
// 末段是**原先内联在 `index.ts` 里的转出**（`export { … } from "./session-controller.contract.ts"`）：
// 生成器重写 `index.ts` 时只保留 `export * from "./x.ts"` 形态，内联转出会整段丢——搬进来才活得过任意次生成
// （缺陷记在 `devpackages/contract-generator/.agents/debts/20261207-契约面index的内联转出会丢.md`）。
export * from "./api-session.contract.ts";
export * from "./conversation-client.contract.ts";
export * from "./input-triggers.contract.ts";
export * from "./session-controller.contract.ts";
export * from "./ui-conversation.contract.ts";
export * from "./ui-session-status.contract.ts";
export * from "./ui-session.contract.ts";
export * from "./ui-workspace.contract.ts";