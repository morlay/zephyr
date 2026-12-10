// 历史库去外键：一次性的表重建。
//
// 判据三条：外键没了、数据一行不少、唯一约束与索引都还在（重建表最容易丢的就是后两者）。
// 夹具用**旧实现建出来的** DDL（外键内联在 CREATE TABLE 里）：现在 `defineTable` 已经生成不出这种表。
import { fragment, openDatabase, type Database } from "@morlay/zephyr-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { dropForeignKeys } from "../store/drop-foreign-keys.ts";

const LEGACY_EVENTS_DDL = [
  'CREATE TABLE "t_session_events" (',
  '  "f_id" INTEGER PRIMARY KEY AUTOINCREMENT,',
  '  "f_session_id" TEXT NOT NULL REFERENCES "t_sessions"("f_session_id") ON DELETE CASCADE,',
  '  "f_event_id" TEXT NOT NULL REFERENCES "t_events"("f_event_id") ON DELETE CASCADE,',
  '  "f_sequence" INTEGER NOT NULL,',
  '  "f_surface_op" TEXT,',
  '  "f_segment_id" INTEGER,',
  '  CONSTRAINT "uq_session_events_session_sequence" UNIQUE ("f_session_id", "f_sequence")',
  ")",
].join("\n");

// 外键的真判据是 `PRAGMA foreign_key_list`（读建表文本只能知道「有没有」，说不了摘干净没）。
async function foreignKeys(database: Database): Promise<{ table: string }[]> {
  return await database.read<{ table: string }>(
    fragment('PRAGMA foreign_key_list("t_session_events")'),
  );
}

describe("历史库去外键", () => {
  test("重建后外键没了、数据还在、唯一约束与索引都还在", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      await database.run(fragment(LEGACY_EVENTS_DDL));
      await database.run(
        fragment('CREATE INDEX "idx_session_events_event_id" ON "t_session_events" ("f_event_id")'),
      );
      await database.run(
        fragment(
          "INSERT INTO \"t_session_events\" (\"f_session_id\", \"f_event_id\", \"f_sequence\") VALUES ('s1', 'e1', 0), ('s1', 'e2', 1)",
        ),
      );
      expect((await foreignKeys(database)).length, "老库有两个外键").toBe(2);

      await dropForeignKeys(database);

      expect(await foreignKeys(database), "外键摘干净了").toEqual([]);
      const counted = await database.read<{ n: number }>(
        fragment('SELECT COUNT(*) AS n FROM "t_session_events"'),
      );
      expect(counted[0]?.n, "数据一行不少").toBe(2);
      // 唯一约束仍在：同 (session, seq) 再插一行必须被拒。
      await expect(
        database.run(
          fragment(
            'INSERT INTO "t_session_events" ("f_session_id", "f_event_id", "f_sequence") VALUES (\'s1\', \'e3\', 0)',
          ),
        ),
      ).rejects.toThrow(/UNIQUE/u);
      // 索引按定义重建了。
      const indexes = await database.read<{ name: string }>(
        fragment('PRAGMA index_list("t_session_events")'),
      );
      expect(indexes.map((row) => row.name)).toContain("idx_session_events_event_id");
    } finally {
      await database.close();
    }
  });
});
