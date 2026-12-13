import { openRdbBackend, rowToEvent } from "@morlay/session-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { fingerprintHex, fragment, openDatabase } from "@morlay/zephyr-rdb";
import { createPostgresTestDatabase } from "@morlay/zephyr-rdb/testing";
import { onTestFinished } from "vitest";
import { sessionV3 } from "../../__tests__/support/session-v3.ts";

const pgUrl = process.env["TEST_PG_URL"];
const pgConfigured = typeof pgUrl === "string" && pgUrl !== "";
const fingerprint = fingerprintHex("dsh-session");

const scheduleTable = `CREATE TABLE t_schedule_tasks (
  f_id text PRIMARY KEY, f_session_id text NOT NULL, f_status text NOT NULL,
  f_record text NOT NULL, f_last_delivery text, f_delivery_history text)`;
const incompatible = { code: "SESSION_STORAGE_INCOMPATIBLE" };
const dropUnique =
  "ALTER TABLE t_session_events DROP CONSTRAINT uq_session_events_session_sequence";
const sequenceIndex = (name: string) =>
  `CREATE UNIQUE INDEX ${name} ON t_session_events(f_session_id, f_sequence)`;

async function fixture(schema = "legacy") {
  const temporary = await createPostgresTestDatabase();
  onTestFinished(temporary.drop);
  const { connectionString } = temporary;
  const db = await openDatabase({ dialect: "postgres", connectionString, schema });
  onTestFinished(() => db.close());
  if (schema !== "public") await db.run(fragment(`CREATE SCHEMA ${db.dialect.quote(schema)}`));
  const seed = async (statements: readonly string[]) => {
    await db.transaction(async (tx) => {
      await tx.run(fragment(`SET LOCAL search_path TO ${db.dialect.quote(schema)}`));
      for (const statement of statements) await tx.run(fragment(statement));
    });
  };
  const open = () => openRdbBackend({ type: "postgres", connectionString, schema });
  const tryOpen = async () => (await open()).close();
  return { db, seed, open, tryOpen };
}

describe.skipIf(!pgConfigured)("PostgreSQL：未标记的历史会话库", () => {
  test("0.1.13：public 出厂注释、独立唯一索引与旧工作区表也能迁移", async () => {
    const { db, seed, open } = await fixture("public");
    await seed([
      "COMMENT ON SCHEMA public IS 'standard public schema'",
      ...sessionV3,
      dropUnique,
      sequenceIndex("uq_session_events_session_sequence"),
      // 更早的版本在 t_schema_meta 写过 v2；0.1.13 没有更新这对值。
      "INSERT INTO t_schema_meta VALUES ('schema_version', '2'), ('application_id', '1146308688')",
      "INSERT INTO t_schema_migrations VALUES ('20261028-legacy-domain-storage', 1)",
      `CREATE TABLE t_workspaces (
        f_id serial PRIMARY KEY, f_workspace_id text NOT NULL UNIQUE, f_path text NOT NULL,
        f_title text NOT NULL, f_created_at text NOT NULL, f_updated_at text NOT NULL,
        f_position integer NOT NULL DEFAULT -1)`,
      `CREATE TABLE t_workspace_sessions (
        f_id serial PRIMARY KEY, f_workspace_id text NOT NULL,
        f_session_id text NOT NULL, f_position integer NOT NULL, UNIQUE (f_workspace_id, f_session_id))`,
      `CREATE TABLE t_workspace_state (
        f_singleton integer PRIMARY KEY CHECK (f_singleton = 1), f_initialized integer NOT NULL,
        f_pending_operation text, f_pending_workspace_id text)`,
      scheduleTable,
    ]);
    const backend = await open();
    try {
      expect(await db.readIdentity()).toEqual({ fingerprint, version: 4 });
      // 旧的二元唯一索引不能残留：v4 同一位置允许软删行和当前行共存。
      await seed([
        "INSERT INTO t_session_events (f_session_id, f_event_id, f_sequence, f_deleted_at) VALUES ('s1', 'e1', 0, 1)",
      ]);
      expect(await backend.reads.getEventRows("s1")).toMatchObject([{ fEventId: "e1" }]);
      expect(
        await db.read(
          fragment(
            "SELECT conname FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace",
          ),
        ),
      ).toEqual([]);
      const names = await db.objectNames();
      for (const old of [
        "t_workspaces",
        "t_workspace_sessions",
        "t_workspace_state",
        "t_schedule_tasks",
      ]) {
        expect(names).not.toContain(old);
      }
    } finally {
      await backend.close();
    }
  });

  test("0.1.13：首次打开迁移到 v4，重开保留库身份、事件与域数据", async () => {
    const { db, seed, open } = await fixture();
    await seed(sessionV3);
    expect(await db.readIdentity()).toBeUndefined();

    for (let attempt = 0; attempt < 2; attempt++) {
      const backend = await open();
      try {
        expect(await db.readIdentity()).toEqual({ fingerprint, version: 4 });
        expect(backend.storeIdentity.endsWith(":store:legacy-store")).toBe(true);
        expect(await backend.reads.getSession("s1")).toMatchObject({
          fHeadEventId: "e1",
          fHeadSequence: 0,
        });
        expect((await backend.reads.getEventRows("s1")).map(rowToEvent)).toMatchObject([
          { type: "session/title", seq: 0, data: { title: "旧标题" } },
        ]);
        expect(await backend.storage.readUnitVersion("schedule")).toBe(1);
        expect(await backend.storage.listDomainRecords("schedule", ["tasks"])).toEqual([
          { table: "tasks", key: "t1", value: { status: "active" } },
        ]);
        expect(await backend.storage.loadProjcache()).toMatchObject([
          { sessionId: "s1", rows: { turnOutline: { ver: 1, seq: 0, val: [1, 2] } } },
        ]);
        const names = await db.objectNames();
        for (const old of [
          "t_schema_meta",
          "t_storage_units",
          "t_storage_records",
          "t_session_projcache_row",
        ]) {
          expect(names).not.toContain(old);
        }
      } finally {
        await backend.close();
      }
    }
  });

  const partialUnique =
    sequenceIndex("uq_session_events_session_sequence") + " WHERE f_sequence > 0";
  const renamedUnique = sequenceIndex("other_sequence");
  const scheduledCleanup = "INSERT INTO t_schema_migrations VALUES ('20261210-v4-cleanup', 1)";
  const otherOwner =
    "INSERT INTO t_schema_meta VALUES ('schema_version', '2'), ('application_id', '12345')";
  const wrongType = "ALTER TABLE t_session_events ALTER COLUMN f_sequence TYPE bigint";
  const commentOn = (schema: string, text: string) => `COMMENT ON SCHEMA ${schema} IS '${text}'`;
  const foreignTable = "CREATE TABLE unrelated (id integer)";

  test.each([
    ["陌生库", "public", [foreignTable]],
    ["空库已有注释", "legacy", [commentOn("legacy", "reserved")]],
    ["混用库", "legacy", [...sessionV3, foreignTable]],
    ["缺少旧表", "legacy", [...sessionV3, "DROP TABLE t_session_counts"]],
    ["同名表列类型不符", "legacy", [...sessionV3, wrongType]],
    ["桥表只有部分唯一索引", "legacy", [...sessionV3, dropUnique, partialUnique]],
    ["桥表独立唯一索引已改名", "legacy", [...sessionV3, dropUnique, renamedUnique]],
    ["已有清理账本", "legacy", [...sessionV3, scheduledCleanup]],
    ["历史身份冲突", "legacy", [...sessionV3, otherOwner]],
    [
      "非 public 的出厂注释",
      "legacy",
      [...sessionV3, commentOn("legacy", "standard public schema")],
    ],
    [
      "额外注释",
      "public",
      [...sessionV3, commentOn("public", "standard public schema (reserved)")],
    ],
    ["外库身份", "legacy", [...sessionV3, commentOn("legacy", "zephyr-rdb:12345678:3")]],
    ["未来版本", "legacy", [...sessionV3, commentOn("legacy", `zephyr-rdb:${fingerprint}:5`)]],
    [
      "身份带后缀",
      "legacy",
      [...sessionV3, commentOn("legacy", `zephyr-rdb:${fingerprint}:3:extra`)],
    ],
  ])("拒绝%s，不改表和注释", async (_, schema, statements) => {
    const { db, seed, tryOpen } = await fixture(schema);
    await seed(statements);
    const comment = () =>
      db.read(
        fragment(
          "SELECT obj_description(oid, 'pg_namespace') AS comment FROM pg_namespace WHERE nspname = ?",
          [schema],
        ),
      );
    const before = await comment();
    const names = await db.objectNames();
    await expect(tryOpen()).rejects.toMatchObject(incompatible);
    expect(await comment()).toEqual(before);
    expect((await db.objectNames()).sort()).toEqual(names.sort());
  });

  test.each([
    [
      "孤立的旧调度表",
      scheduleTable,
      "INSERT INTO t_schedule_tasks (f_id, f_session_id, f_status, f_record) VALUES ('other', 's1', 'active', '{}')",
      "SELECT f_id AS id FROM legacy.t_schedule_tasks",
    ],
    [
      "允许空键的记录表",
      "ALTER TABLE t_storage_records ALTER COLUMN f_key DROP NOT NULL",
      `INSERT INTO t_storage_records VALUES ('schedule', 'tasks', NULL, '{"id":"other"}')`,
      "SELECT f_value::json ->> 'id' AS id FROM legacy.t_storage_records WHERE f_key IS NULL",
    ],
  ])("拒绝%s，不丢弃未搬迁的旧行", async (_, shape, insert, query) => {
    const { db, seed, tryOpen } = await fixture();
    await seed([...sessionV3, shape, insert]);
    await expect(tryOpen()).rejects.toMatchObject(incompatible);
    expect(await db.readIdentity()).toBeUndefined();
    expect(await db.read(fragment(query))).toEqual([{ id: "other" }]);
  });

  test("收尾记账失败回滚身份、结构与账本；修复后可重试", async () => {
    const { db, seed, open, tryOpen } = await fixture();
    await seed([
      ...sessionV3,
      "INSERT INTO t_schema_meta VALUES ('schema_version', '3'), ('application_id', '1146308688')",
      // 在域搬迁记账时版本还不能是 4；等收尾已经写完版本再人为中断。
      `ALTER TABLE t_schema_migrations ADD CONSTRAINT no_early_v4 CHECK (
        f_id <> '20261209-domain-storage-shape' OR
        obj_description('legacy'::regnamespace, 'pg_namespace') IS DISTINCT FROM 'zephyr-rdb:${fingerprint}:4')`,
      "ALTER TABLE t_schema_migrations ADD CONSTRAINT stop_cleanup CHECK (f_id <> '20261210-v4-cleanup')",
    ]);
    const names = await db.objectNames();
    await expect(tryOpen()).rejects.toMatchObject({
      sqlState: "23514",
      cause: { constraint: "stop_cleanup" },
    });
    expect(await db.readIdentity()).toBeUndefined();
    expect((await db.objectNames()).sort()).toEqual(names.sort());
    expect(await db.read(fragment("SELECT f_id FROM legacy.t_schema_migrations"))).toEqual([]);
    await seed(["ALTER TABLE t_schema_migrations DROP CONSTRAINT stop_cleanup"]);
    const backend = await open();
    try {
      expect(await db.readIdentity()).toEqual({ fingerprint, version: 4 });
      expect(await backend.storage.listDomainRecords("schedule", ["tasks"])).toHaveLength(1);
    } finally {
      await backend.close();
    }
  });
});
