// 探针：冷/热会话带 `session/title` 事件时，标题的几条读路径是否一致（readTitleSnapshot / 投影缓存行 / f_title）。
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  SessionId,
  SessionQuery,
  SessionSeq,
  type SessionEvent,
} from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { startHarness } from "../../__tests__/support/host.ts";
import { textOf } from "../../__tests__/support/sqlite.ts";

function titledLog(title: string): SessionEvent[] {
  const events = turnLog(0, 1);
  return [
    ...events,
    {
      seq: SessionSeq(events.length),
      time: 5000,
      type: "session/title",
      data: { title, messageSeqs: [], source: { kind: "user" } },
    },
  ];
}

describe("标题读路径探针", () => {
  test("冷会话带 session/title：readTitleSnapshot / 缓存行 / f_title 一致", async () => {
    const harness = await startHarness();
    try {
      const id = "title-probe";
      const handle = await harness.app.get(SessionPersistence).create(meta(id, "/work"));
      await handle.append(titledLog("探针标题"));
      await handle.close();
      const query = harness.app.get(SessionQuery);
      const title = await query.readTitle(SessionId(id));
      const db = new DatabaseSync(join(harness.root, "sessions", "sessions.sqlite"));
      const fTitleRow = db.prepare("SELECT f_title FROM t_sessions WHERE f_session_id = ?").get(id);
      const hasCache =
        db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
          .get("u_session_projcache_sessions") !== undefined;
      const cacheRow = hasCache
        ? db.prepare("SELECT value FROM u_session_projcache_sessions WHERE key = ?").get(id)
        : undefined;
      db.close();
      const fTitle = fTitleRow === undefined ? undefined : textOf(fTitleRow, "f_title");
      const cache = cacheRow === undefined ? undefined : textOf(cacheRow, "value");
      // rdb 侧读路径（readTitleSnapshotOf：最后一条 session/title → foldSessionTitle）与列 f_title 一致。
      expect(title?.title).toBe("探针标题");
      expect(fTitle).toBe("探针标题");
      // 缓存行表未装时没有投影检查点行（装了则 title 值必须与列一致，不能是 null）。
      if (cache !== undefined) expect(cache).toContain("探针标题");
    } finally {
      await harness.dispose();
    }
  });
});
