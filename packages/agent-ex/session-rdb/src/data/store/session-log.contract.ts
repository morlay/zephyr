// v4 的日志端口：一份日志的「读 / 写 / 派生」只经这里，**表引用只在 `data/store/` 内**。
//
// 设计见 `.agents/designs/20261209-会话日志、派生与继承.md`：
// `fork` 是「1 行继承 + 复制前缀回合行 + 只写切点之后的事件」，读是「父段 + 自己的段按 seq 合并」。
// 本文件只是这三块**各自的 home** 的索引（不再另立一套 `segments` / `segment_paths` 闭包模型——
// 那个模型明确不在 v4 里，见 `.agents/designs/20261209-会话日志、派生与继承.md` 的「风险、已知限制与未决问题」）。

// —— 读：唯一的入口（窗口 / 地板 / 条件 / 事件体四个参数） ——
export { createLogRead, segmentFloor } from "./log-read.ts";
export type { LogReadDeps, LogRowsRequest, LogRowsResult } from "./log-read.ts";

// —— 回合（`t_session_turns`）：折叠是纯函数，库操作是另一份 ——
export { turnEdgeOf, turnEdgesOf, turnRowsOf } from "./turns.ts";
export type { TurnEdge, TurnRow, TurnStatus } from "./turns.ts";

// —— 继承（`t_session_inheritance`）：一行继承 + 段拼接 ——
export { bridgeAtSeq, logSegmentsOf, readInheritance } from "./inheritance.ts";
export type { InheritanceMode, InheritanceRow, LogSegment } from "./inheritance.ts";

// —— 写：追加 / 派生 / 截断的事务边界在 `write-path.ts`（回合与继承的行由上面两份模块维护） ——
