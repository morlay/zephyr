import { describe, expect, test } from "@morlay/zephyr/testing";
import { ensureSchema, openDatabase, wrapDatabase, type Database } from "@morlay/zephyr-rdb";
import { createPostgresTestDatabase } from "@morlay/zephyr-rdb/testing";
import { onTestFinished } from "vitest";
import { events, eventUsage, sessionEvents } from "../entities/index.ts";
import { collectOrphans, collectOrphansBatch } from "../store/session-ops.ts";

// 只看小表的结果区分不了 NOT IN 与相关反查。用真实的 PostgreSQL 渲染器守住两个入口、两对同名列。
test("分批与整段回收都按外层事件 id 反查，不对整张内表做 NOT IN", async () => {
  const selects: string[] = [];
  const deletes: string[] = [];
  const db = wrapDatabase("postgres", {
    schema: "other",
    async *iterate(text) {
      selects.push(text);
      yield { id: "gone", at: 1 };
    },
    async run(text) {
      if (text.startsWith('DELETE FROM "other"."t_event_usage"')) deletes.push(text);
    },
  });
  await collectOrphansBatch(db, { batchSize: 400 });
  await collectOrphans(db);
  expect(selects).toHaveLength(2);
  expect(deletes).toHaveLength(2);
  for (const sql of [...selects, ...deletes]) {
    expect(sql).not.toMatch(/NOT IN\s*\(\s*SELECT/iu);
    expect(sql).toMatch(/NOT\s*\(?\s*EXISTS/iu);
  }
  for (const sql of selects) {
    expect(sql).toContain('"t_session_events"."f_event_id" = "t_events"."f_event_id"');
  }
  for (const sql of deletes) {
    expect(sql).toContain('"t_events"."f_event_id" = "t_event_usage"."f_event_id"');
  }
});

async function fixture(dialect: "sqlite" | "postgres") {
  const temporary = dialect === "postgres" ? await createPostgresTestDatabase() : undefined;
  if (temporary !== undefined) onTestFinished(temporary.drop);
  const db = await openDatabase(
    temporary === undefined
      ? { dialect: "sqlite", path: ":memory:" }
      : { dialect: "postgres", connectionString: temporary.connectionString },
  );
  onTestFinished(() => db.close());
  await ensureSchema(db, [events, sessionEvents, eventUsage]);
  return db;
}

async function usageIds(db: Database) {
  const usage = eventUsage.table(db);
  const ids = [];
  for await (const row of usage.select({ id: usage.f_event_id }).orderBy(usage.f_event_id)) {
    ids.push(row.id);
  }
  return ids;
}

const pgUrl = process.env["TEST_PG_URL"];
const pgConfigured = typeof pgUrl === "string" && pgUrl !== "";
for (const dialect of ["sqlite", "postgres"] as const) {
  describe.skipIf(dialect === "postgres" && !pgConfigured)(`${dialect}：孤儿回收`, () => {
    test("按游标跨过共享和软删引用；仅命中时清掉所有失去事件的用量", async () => {
      const db = await fixture(dialect);
      const batch = (after?: number) =>
        db.transaction((tx) =>
          collectOrphansBatch(tx, { batchSize: 1, ...(after === undefined ? {} : { after }) }),
        );
      const usage = eventUsage.table(db);
      const fields = { f_created_at: 0, f_day: "1970-01-01" };
      await usage.insert({ f_event_id: "stale", ...fields });

      const ids = ["shared", "a", "tombstone", "b", "c"];
      await events.table(db).insertMany(ids.map((f_event_id) => ({ f_event_id, f_data: "{}" })));
      await usage.insertMany(ids.map((f_event_id) => ({ f_event_id, ...fields })));
      await sessionEvents.table(db).insertMany([
        { f_event_id: "shared", f_session_id: "s1", f_sequence: 0, f_deleted_at: 0 },
        { f_event_id: "shared", f_session_id: "s2", f_sequence: 0, f_deleted_at: 0 },
        { f_event_id: "tombstone", f_session_id: "s1", f_sequence: 1, f_deleted_at: 1 },
      ]);
      // 直接从中间起跑：只删游标后的 b、c，a 仍在；原本就悬空的用量随首个非空批一起清掉。
      expect(await batch(2)).toEqual({ removed: 1, cursor: 4 });
      expect(await usageIds(db)).toEqual(["a", "c", "shared", "tombstone"]);
      expect(await batch(4)).toEqual({ removed: 1, cursor: 5 });
      await usage.insert({ f_event_id: "stale", ...fields });
      expect(await batch(5)).toEqual({ removed: 0, cursor: undefined });
      expect(await usageIds(db)).toEqual(["a", "shared", "stale", "tombstone"]);
      expect(await batch()).toEqual({ removed: 1, cursor: 2 });
      expect(await usageIds(db)).toEqual(["shared", "tombstone"]);
    });
  });
}

test("SQLite：TEXT PRIMARY KEY 可为 NULL，只有删空事件表才清掉这种用量", async () => {
  const db = await fixture("sqlite");
  await eventUsage.table(db).insert({ f_event_id: null, f_created_at: 0, f_day: "1970-01-01" });
  await events.table(db).insertMany([
    { f_event_id: "a", f_data: "{}" },
    { f_event_id: "b", f_data: "{}" },
  ]);
  expect(await db.transaction((tx) => collectOrphansBatch(tx, { batchSize: 1 }))).toEqual({
    removed: 1,
    cursor: 1,
  });
  expect(await usageIds(db)).toEqual([null]);
  expect(await db.transaction((tx) => collectOrphans(tx))).toBe(1);
  expect(await usageIds(db)).toEqual([]);
});
