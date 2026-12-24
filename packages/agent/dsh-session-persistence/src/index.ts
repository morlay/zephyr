// 会话持久化：落盘实现 + 装配模块。
//
// **不聚合 `./contract`**：包根带的是服务实现与装配函数，都拖宿主依赖；消费方要契约（`SessionPersistence`）
// 只走 `@morlay/dsh-session-persistence/contract`，否则引一次包根就把宿主实现带进前端 bundle。
export * from "./session-persistence.service.ts";
export * from "./session-persistence.provide.ts";

// 包根**不**转出上游的整份导出：只显式列出宿主侧要用的那几个运行期值（**宿主值面**）。
// 契约面（`./contract`）只出类型与抽象类投影——那里的一条上游值边会把上游运行时拖进引契约面的每个
// 消费方（含浏览器半）。
//
// 为什么这些是值：五个错误类（`instanceof` 分派）、版本品牌 `SessionPersistenceRevision`（铸造函数）、
// 落盘纯函数与常量（header / 批次 / 连续性 / fork 源校验，落盘口径要两端同一套）。
export {
  SESSION_FORK_INHERITED_COUNT_MISMATCH,
  SessionAlreadyExistsError,
  SessionAlreadyOwnedError,
  SessionHandleClosedError,
  SessionPersistenceNotFoundError,
  SessionPersistenceRevision,
  SessionReadOnlyError,
  assertContiguous,
  assertStoredId,
  assertVersion,
  checkForkSource,
  materializeAppendBatch,
  materializeCreateHeader,
  validateStoredEvents,
} from "@deepseek-ai/dsh-session-persistence";
export * from "./jsonl.service.ts";
