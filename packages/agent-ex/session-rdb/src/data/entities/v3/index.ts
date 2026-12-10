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