// 会话面的**上游词汇**：契约签名里出现的类型，不是 Context 服务，生成器产不出它们（没有服务可投影）。
//
// 为什么集中在契约面：扩展层与 ui 面**只许引能力层的出口**（`packages/agent-ex/AGENTS.md` 判据②），
// 直接引 `@deepseek-ai/*` 会在扩展层收一条上游依赖边。类型一律走 `/types` 或 `src/*.ts` 这类纯类型面——
// 擦除后不建运行期绑定，契约面（两端共用）也就不会把上游运行时拖进浏览器闭包。
export type {
  AgentCancelCause,
  EpochHeader,
  RequestContext,
  SessionEvent,
  SessionEventMap,
  SessionEventType,
  SessionHeader,
  SessionHeaderMeta,
  SessionSeqCursor,
  SurfaceEvent,
  SurfaceEventType,
  SurfaceOp,
} from "@deepseek-ai/dsh-session/types";

// 查询面（`SessionQuery` 契约的入参与返回值）。
export type {
  SessionEventReadRequest,
  SessionEventRecord,
  SessionEventResultFilter,
  SessionEventSearchDocument,
  SessionEventSearchPage,
  SessionEventTraceObservation,
  SessionEventWindow,
  SessionLineageTrace,
  SessionListMetadata,
  SessionLogSnapshot,
  SessionRecord,
  SessionResultFilter,
  SessionResultRange,
  SessionSearchHit,
  SessionSearchPage,
  SessionSurfaceSnapshot,
  SessionTitleObservation,
  SessionTitleObservationResult,
} from "@deepseek-ai/dsh-session-query/types";
export type { SessionObservation, SessionObservationOptions } from "@deepseek-ai/dsh-session-query";

// 数据面词汇：观测交出去的只读数据面（`SessionObservation.data`）与 fork 的入参。
export type { ReadonlySessionData, SessionForkOptions } from "@deepseek-ai/dsh-session-data";
// 消息解释器：观测/detached 会话构造时按事件类型给投影定义（上游 `src/surface.ts`，从 `/types` 取不到，走包根的类型面）。
export type { SessionMessageProjection } from "@deepseek-ai/dsh-session";

// 投影面（`SessionProjections` / `SessionProjectionCache` 的入参与快照）。
// 检查点行是 `CheckpointRows`（`键 → {ver, seq, val}`）：上游 0.3.0 把「检查点」这个概念收进 State Map，
// `ProjectionCheckpoint` / `ProjectionCheckpointRow` 已不存在。
export type {
  ProjectionHandle,
  ProjectionKeySelection,
  ProjectionSnapshot,
} from "@deepseek-ai/dsh-session-projection";
export type { SessionProjectionMap } from "@deepseek-ai/dsh-session-projection/types";
export type { CheckpointIdentity, CheckpointRows } from "@deepseek-ai/dsh-session-projection-cache";
