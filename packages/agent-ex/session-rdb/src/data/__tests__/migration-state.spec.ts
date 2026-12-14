// 库层面的「待迁移」口径：有 turn/start 事件、但没有回合行的会话才算未建索引。
//
// 两个坑（真机上踩出来的）：
// 1. 「空会话」（只有 permission/preset、sandbox/mode 这类 config 事件）本来就没有回合行——报成
//    「未建索引」就是一个永远不消失的假 banner（真库上 12 个）。
// 2. 认回合要用 f_type = turn/start，不能用 f_kind = turn（后者把「只有 turn/end」的异常会话也算进来）。
import { E } from "@morlay/zephyr-rdb";
import { SessionSeq } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { describe, expect, test } from "vitest";
import { sessionTurns } from "../entities/index.ts";
import { countUnmigratedSessions } from "../store/migration-state.ts";
import { mount, type MountedRow } from "../../__tests__/support/base.ts";

// 一条 config 事件（不算回合）。
function configEvent(): SessionEvent {
  const event = {
    type: "permission/preset",
    seq: SessionSeq(0),
    time: 1,
    data: { preset: "workspace-write" },
  } satisfies SessionEvent;
  return event;
}

async function seed(
  mounted: MountedRow,
  id: string,
  events: readonly SessionEvent[],
): Promise<void> {
  const handle = await mounted.persistence.create(meta(id));
  try {
    await handle.append(events);
  } finally {
    await handle.close();
  }
}

describe("待迁移会话的口径", () => {
  test("只有 config 事件的空会话：不算未迁移（0），banner 不出现", async () => {
    const mounted = await mount();
    try {
      await seed(mounted, "config-only", [configEvent()]);
      const db = mounted.persistence.backend.database;

      expect(await countUnmigratedSessions(db)).toBe(0);
      const status = await asRdbStore(mounted.persistence).libraryStatus();
      expect(status.unmigratedSessions).toBe(0);
    } finally {
      await mounted.dispose();
    }
  });

  test("有 turn/start 但回合行被删掉：计 1（banner 出现）", async () => {
    const mounted = await mount();
    try {
      await seed(mounted, "needs-index", turnLog(0, 1));
      const db = mounted.persistence.backend.database;
      // 正常情况下写路径已经补了回合行：手工清掉，模拟「还没迁移」。
      const turns = sessionTurns.table(db);
      await turns.delete(E.eq(turns.f_session_id, "needs-index"));

      expect(await countUnmigratedSessions(db)).toBe(1);
      expect((await asRdbStore(mounted.persistence).libraryStatus()).unmigratedSessions).toBe(1);
    } finally {
      await mounted.dispose();
    }
  });
});
