// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 端点面交生成器后，生成器产不出的东西住这里。**别把新东西随手塞进来**：先回答「上游有没有
// `@Remote`、生成器为什么不产」，写不出理由就是该回去修生成器。
//
// 一、`session-id.ts`：`SessionId` / `isSessionId` 与两个上游会话类型的**纯转出**。铸造器自声明在
//   契约面（`contract/_internal/session-identity.contract.ts`），生成器不产这种「跨面再转出一次」的 shim；
//   浏览器半（`./ui`）要 `SessionId()` 而包根带宿主实现，所以这一面必须留一个出口。
//
// 二、`session-controller.ts`：`sessions` 服务的**名字转出 + 五个词汇**（类与成员都已经是生成物
//   `contract/sessions.contract.client.ts` 的）。**不再是一份手写契约**：上游 `client:sessions` 是
//   `import('./contract/sessions.ts').ISessions` 型，生成器早先读不到（声明树是 `.d.ts`、声明里的路径是
//   `.ts`，两条都落空 → 空令牌），修掉之后 15 个成员照上游投影。这里只留生成器不产的两样：
//   类名 `SessionsClient` → 本包公开面一直叫的 `SessionController`（同一个类对象，令牌身份不变），
//   以及 `SessionScope` / `SessionView` / `SessionCatalogState` / `SessionCatalog` / `SessionRetainHandle`。
//
// 三、`session-endpoint-vocabulary.ts`：上游 wire 词汇的**转出**（生成器只投影端点，不转出词汇）。
//   只留真有消费方的 5 个名字：那一面是两端共用的，浏览器半不该为此去引上游包根。
export * from "./session-controller.ts";
export * from "./session-endpoint-vocabulary.ts";
export * from "./session-id.ts";
