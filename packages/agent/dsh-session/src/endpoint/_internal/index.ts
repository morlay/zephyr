// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 端点面交生成器后，生成器产不出的东西住这里。**别把新东西随手塞进来**：先回答「上游有没有
// `@Remote`、生成器为什么不产」，写不出理由就是该回去修生成器。
//
// 一、`session-controller.remote.ts`：上游 `@deepseek-ai/dsh-api-session-controller/remote` 的
//   **具名 descriptor 转出**（`SESSION_CONTROLLER_REMOTE`）。生成器只在组类上写 `loadTypertRemote`
//   （匿名、懒加载），不产具名转出；而这一份是**唯一该用的 descriptor**——上游控制器就是宿主实现，
//   自己编译第二份会造出两份 wire 声明（`session/list` 的 `_request` vs `request` 就是这么炸的）。
//   消费方：`dsh-session/src/ui/session.endpoint.client.ts`（`$mount`）、`dsh-conversation/src/server/`
//   的两处 `typert.remotes.register`。
//
// 二、`session-id.ts`：`SessionId` / `isSessionId` 与两个上游会话类型的**纯转出**。铸造器自声明在
//   契约面（`contract/_internal/session-identity.contract.ts`），生成器不产这种「跨面再转出一次」的 shim；
//   浏览器半（`./ui`）要 `SessionId()` 而包根带宿主实现，所以这一面必须留一个出口。
//
// 三、`session-controller.ts`：`sessions` 服务的**端口**（`@Injectable({ name: "sessions" })`）。
//   **归属判过：它其实属于契约面**——生成器已经从上游 `@deepseek-ai/dsh-api-session-controller` 投影出
//   `contract/i-sessions.contract.client.ts`（同一个服务、同一个注册名 `sessions`，成员签名逐条取上游）。
//   但换过去是**跨包改名**：类名 `SessionController` → `ISessions`，消费方在 `dsh-workspace` 的 UI、
//   `dsh-conversation` 的 `contract/_internal/session-controller.contract.ts` 等包外位置，且生成那份还要先在
//   `package.json` 声明 3 个上游依赖（`dsh-client-store` / `dsh-subagent` / `dsh-workspace`）并重生成整包。
//   所以这一步留给会话域的收口，本文件先让它别住在面上。
//
// 四、`group-names.ts`：`sessionGroupName()` 是 `groupNameOf(SessionEndpoint)` 的一行包装，生成器不产取值面。
//   7 处消费方（`dsh-conversation` 的输入区 / 交付物 / 设置页各 slot 与 `session-controller.service.ts`）
//   按它拼 `remoteNamespaceKey(…)` 与 `whenNamespace(…)`。
//
// 五、`session-endpoint-vocabulary.ts`：上游 wire 词汇的**转出**（生成器只投影端点，不转出词汇）。
//   只留真有消费方的 5 个名字：那一面是两端共用的，浏览器半不该为此去引上游包根。
export * from "./group-names.ts";
export * from "./session-controller.remote.ts";
export * from "./session-controller.ts";
export * from "./session-endpoint-vocabulary.ts";
export * from "./session-id.ts";
