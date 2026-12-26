// session 的**宿主半**（`@morlay/dsh-session/server`）：宿主面的装配函数 + wire 端点实现。
//
// 装配面只从这里取 `provideXxx`（host 侧）；浏览器半在 `./ui`，契约与默认实现在包根。
// 整入口（装配面一行）：数据面五段合一；「不同主题」的分段入口仍在下面各自导出。
export { provideSessionServer } from "./session-server.provide.ts";
export { provideSession } from "./session.provide.ts";

// 上游那两个 plugin 类（投影注册表 / store）：消费方要用的是**类本身**（`fromCordis(契约, Plugin)`），
// 直接从这里转出，不再各套一层只做转出的文件。
export { default as SessionProjectionRegistry } from "@deepseek-ai/dsh-session-projection";
export { default as SessionStorePlugin } from "@deepseek-ai/dsh-session-store";

// 会话宿主的行实现（host 侧；root 不再导出，浏览器半取不到它们）。
export { provideSessionProjection } from "./session-projection.provide.ts";
export { provideSessionProjectionCache } from "./session-projection-cache.provide.ts";
export { provideSessionQuerySqlite } from "./session-query.provide.ts";
export { provideSessionSearchSqlite } from "./session-search.provide.ts";
export { provideTokenMeter } from "./token-meter.provide.ts";
export { provideSessionsHost } from "./sessions-host.provide.ts";

// 会话身份的两个值在**契约面**自声明（`contract/_internal/session-identity.contract.ts`）：这里经契约面的
// 出口转出，宿主侧的老入口（`@morlay/dsh-session/server`）名字不变，而那个上游 index 不再被拖进来。
export { SESSION_FORMAT_VERSION, SessionLogOffset } from "../contract/index.ts";
// `skills` 端点的宿主服务类（上游 `dsh-api-session-controller` 的 `SessionSkillCatalog`）：会话域是那一面
// 的本地承载者，宿主值面（`/server`）转出它；`dsh-conversation` 的包根按这个名字交出去。
export { SessionSkillCatalog } from "@deepseek-ai/dsh-api-session-controller";
// `session` 组端点的宿主实现类（上游 `SessionController`）：`fromCordis` 要的是**真类**，所以出在宿主值面。
export { default as SessionControllerPlugin } from "@deepseek-ai/dsh-api-session-controller";
export { SessionStatsDefault } from "../session-stats.service.ts";
export { TokenMeter } from "@deepseek-ai/dsh-token-meter";
