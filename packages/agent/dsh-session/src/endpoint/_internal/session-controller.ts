// `sessions` 服务的端口：**契约面已是生成物**（`contract/sessions.contract.client.ts`）。
//
// 上游把它写在 `@deepseek-ai/dsh-api-session-controller` 的 `client/index.ts`：
// `sessions: import('./contract/sessions.ts').ISessions`——生成器现在读得出来（`import` 型路径 + 声明树
// 两条都对上了），15 个成员逐条取自上游，所以这一面不再手写。本文件只留两件生成器不产的东西：
//
// ① **名字转出**：生成物按上游键叫 `SessionsClient`，本包公开面一直叫 `SessionController`（包外按这个名字
//   注入）。转出同一个类对象，所以令牌身份不变——`inject(SessionController)` / `app.get(…)` 零改动。
//   令牌名 `sessions` 由生成物写（上游 `ClientSessions` 在构造里 `rootCtx.reflect.provide("sessions", this)`
//   发布它）：对齐上游面靠**令牌身份 + 令牌名**两件事，缺一条就只在单机装配里成立。
// ② **五个词汇的类型别名**：生成器只投影服务，词汇不产。它们一律从句法面的成员类型取（不从上游 `ISessions`
//   另写一份形状）：交出去的就是上游那个对象，收窄是谎报（`scope(id)` / `sessionOf(ctx)` 尤其明显）。
import { SessionsClient as SessionController } from "@morlay/dsh-session/contract";

export { SessionController };

/** 会话作用域：上游 `AgentContext`（= 契约 `scope` 的返回）。 */
export type SessionScope = NonNullable<ReturnType<SessionController["scope"]>>;

/** 会话视图：上游 `SessionFace`（= 契约 `sessionOf` 的返回）。 */
export type SessionView = NonNullable<ReturnType<SessionController["sessionOf"]>>;

/** 会话目录快照：上游 `SessionListState`（= 契约 `list` 的快照类型）。 */
export type SessionCatalogState = ReturnType<SessionController["list"]["getSnapshot"]>;

/** 会话目录的只读 observable：上游 `ObservableSnapshot<SessionListState>`。 */
export type SessionCatalog = SessionController["list"];

/** 保留句柄：上游 `SessionReference`（= 契约 `retain` 的返回，`using` 的 callback 收到的也是它）。 */
export type SessionRetainHandle = ReturnType<SessionController["retain"]>;
