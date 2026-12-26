// 包根**不聚合** `./contract`（跨面转出会把宿主实现拖进浏览器 bundle）：
// 契约、事件命名空间与品牌都走 `@morlay/dsh-session/contract`。
// 浏览器半要的会话身份（`SessionId` 等）从 `./contract` 取；包根只出宿主侧的值与默认实现。
// 上游会话的**运行期值与数据**（宿主值面）：`Session`（`Session.create(...)` 造只读视图的类）与
// `KNOWN_SESSION_EVENT_TYPES`（盘上 `type` 的已知集合，改用它校类型）。契约面只出形状，值在这里——
// 契约面两端共用，一条上游值边就把上游运行时拖进引它的每个消费方（判据 A / B）。
export { KNOWN_SESSION_EVENT_TYPES } from "@deepseek-ai/dsh-session";
// `canonicalHeader` / `headerEquals`：请求头的规范化与等值判据（`agent/request` 的提案要按同一个口径算）。
export { Session, canonicalHeader, headerEquals } from "@deepseek-ai/dsh-session-store";

// 落盘格式与日志读写的**纯函数 / 目录实例**（宿主侧按文件名认第几代、把日志折成表层、修被打断的回合）：
// 只被宿主用（落盘读取、导出、查询实现），所以出在包根而不是契约面。
export {
  checkSessionLog,
  interruptedTurnClosers,
  snapshotSessionEvent,
} from "@deepseek-ai/dsh-session";

// 只读会话的构造材料：上游 0.2.3 把 `Session.create(id, events, …)` 换成数据面（`SessionData`）构造，
// 造 detached / 只读会话要自己把日志折成 `SessionData`（`checkSessionLog` 校验 + 数组实现）。
// 两者都是宿主值面的纯值，扩展层与下游域的读面从包根取，不各自引上游。
export {
  appendInheritedSeedMarker,
  ArraySessionData,
  ReadonlyArraySessionData,
  buildForkCreation,
} from "@deepseek-ai/dsh-session-data";
// `foldSurface` 已不在上游（`surface.ts` 只剩注释里提它）：这条转出随上游一起删。
export {
  parseSessionFormatLogFilename,
  sessionFormatLogFilename,
} from "@deepseek-ai/dsh-session-format";
export {
  createSessionFormatCatalogWithChildren,
  sessionFormatCatalog,
} from "@deepseek-ai/dsh-session-format-catalog";

// 查询面的**运行期值**（引擎 / 错误类 / 六个纯函数 / 窗口常量）：消费方是 RDB 查询实现与导出面（都在宿主侧）。
export {
  SESSION_QUERY_READ_WINDOW_MAX,
  SessionQueryError,
  buildSessionEventRecords,
  buildSessionEventSearchDocuments,
  extractSessionEventText,
  filterSessionEventDocuments,
  materializeSessionEventResultFilters,
  materializeSessionResultFilters,
} from "@deepseek-ai/dsh-session-query";
export { SessionQueryEngine } from "@deepseek-ai/dsh-session-query";
// 检索面的**运行期值**（错误类）：消费方是 RDB 检索实现与宿主侧（上游按 `instanceof SessionSearchError` 分类错误）。
export { SessionSearchError } from "@deepseek-ai/dsh-session-search";
export {
  currentSurfaceEvents,
  traceEvent,
  traceSession,
} from "@deepseek-ai/dsh-session-query/src/tracing.ts";

// 会话域：核心（生命周期 / 投影 / 查询 / token 计量）的契约与默认实现都在根上——它们拆不开。
// **装配函数不在根上**：宿主面在 `./server`、浏览器面在 `./ui`（装配面只从这两个面取 `provideXxx`）。
// 两个子域各有出口、都不从这里导出：`./session-title`（独立能力）与 `./checkpoint-policy`（它依赖 agent，
// 放根会让会话核心反向依赖 agent）。
export * from "./session.service.ts";
// 会话数据面那一格（`ctx.sessionData`）：上游 0.2.3 新拆出来，`AgentLoopService` 的 `static inject` 要它。
export * from "./session-data.service.ts";
export * from "./session-projection-store.service.ts";
export * from "./session-projection-cache.service.ts";
export * from "./session-query.service.ts";
export * from "./session-search.service.ts";
export * from "./token-meter.service.ts";
// 事件统一放在契约面的 `SessionEvents` 命名空间下（`@morlay/dsh-session/contract`）：不与服务混在同一个出口里。
export * from "./session-turn-outline.service.ts";
// 会话统计投影那一行是**宿主能力服务**（`extends fromCordis(<非端点契约>)`），按面的规矩归包根；
// 装配面仍从 `./server` 取（那里转出同一个名字）。
export * from "./session-stats.service.ts";
