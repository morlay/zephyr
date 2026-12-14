import { persistenceState } from "./persistence-state.ts";
import { sessions } from "./sessions.ts";
import { events } from "./events.ts";
import { sessionEvents } from "./session-events.ts";
import { storageUnits } from "./storage-units.ts";
import { unitGlobals } from "./storage-units.ts";
import { eventUsage } from "./event-usage.ts";
import { sessionUsage } from "./session-usage.ts";
import { sessionCounts } from "./session-counts.ts";
import { sessionSegments } from "./session-segments.ts";
import { sessionTurns } from "./session-turns.ts";
import { sessionInheritance } from "./session-inheritance.ts";
import { attachmentRefs } from "./attachment-refs.ts";
import { organizeRuns } from "./organize-runs.ts";

export { persistenceState };
export { sessions };
export { events };
export { sessionEvents };
export { storageUnits };
export { unitGlobals };
export { eventUsage };
export { sessionUsage };
export { sessionCounts };
export { sessionSegments };
export { sessionTurns };
export { sessionInheritance };
export { attachmentRefs };
export { organizeRuns };

// 库结构的唯一事实来源：一份定义两方言共用（列类型由 rdbkit 的方言渲染，不另抄一份 PG 清单）。
//
// **软删只在两张表上**：`t_sessions` 与 `t_session_events`（`f_deleted_at`，`0` = 活着）。
// 就地截断（rewind）撤掉的是「日志里的那一段」，其余表都是从**活行**算出来的派生数据，
// 跟着重算或修剪，不另记标记 —— 多记一处就是多一个会漂的口径：
//
// - `t_session_turns` / `t_session_segments`：按活行重算边界（跨过截断点的回合收回 open，段跟着收）；
// - `t_session_usage` / `t_session_counts` / `t_event_usage`：按活行重建（口径是「日志即真相」）；
// - `t_attachment_refs`：按**事件**归属，软删期间引用必须留着 —— 删了的话下一次整理会把还在恢复窗口里的图从磁盘删掉；
// - `t_session_inheritance`：级联软删时**删行**而不是打标记（留着它，父的墓碑行永远收不掉，整理会永久 `PREFIX_INCOMPLETE`）。
//
// 理由见 `.agents/adrs/20261210-rewind走就地截断与软删.md`。
export const sqliteTableDefs = [
  persistenceState,
  sessions,
  events,
  sessionEvents,
  storageUnits,
  unitGlobals,
  eventUsage,
  sessionUsage,
  sessionCounts,
  sessionSegments,
  sessionTurns,
  sessionInheritance,
  attachmentRefs,
  organizeRuns,
] as const;
