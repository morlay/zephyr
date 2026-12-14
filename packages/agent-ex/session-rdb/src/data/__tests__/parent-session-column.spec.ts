// `f_parent_session` 的三件事：**新库就是 `NOT NULL DEFAULT ''`**、**老库迁移成同一形状**、**索引真的被用上**。
//
// 为什么值得单独钉：这一列同时是「有没有父」与「父是谁」两件事的载体。可空的时候两者撞在 NULL 上，
// 孤儿判据只能靠猜（真机事故：父一删、子代理会话跟着永久消失；NULL 的那批下次整理被删光）。
import { DatabaseSync } from "node:sqlite";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { mount } from "../../__tests__/support/base.ts";
import { recordView } from "../record.ts";

const PARENT_INDEX = "idx_sessions_parent_session";
const MIGRATION_ID = "20261213-sessions-parent-not-null";

interface ColumnInfo {
  readonly name: string;
  readonly notnull: number;
  readonly dflt_value: string | null;
}

// 一行 SQLite 结果按字段读（不写 `as`：断言会把「取错了列」藏成 `undefined`）。
function rowOf(value: unknown): Record<string, unknown> {
  const record = recordView(value);
  if (record === undefined) throw new Error("期望一行结果");
  return record;
}

function columnOf(sqlite: DatabaseSync, column: string): ColumnInfo | undefined {
  const rows = sqlite.prepare('PRAGMA table_info("t_sessions")').all();
  for (const value of rows) {
    const row = rowOf(value);
    if (row["name"] !== column) continue;
    return {
      name: row["name"],
      notnull: Number(row["notnull"]),
      dflt_value: typeof row["dflt_value"] === "string" ? row["dflt_value"] : null,
    };
  }
  return undefined;
}

function indexNamesOf(sqlite: DatabaseSync): string[] {
  const rows = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 't_sessions'")
    .all();
  // `sqlite_autoindex_*` 是表级 UNIQUE 约束的隐式索引（`f_session_id` 那条），不在 `indexes` 定义里。
  return rows
    .map((value) => String(rowOf(value)["name"]))
    .filter((name) => !name.startsWith("sqlite_autoindex_"))
    .sort();
}

/**
 * 把一个「已经是新形状」的库退回到老形状（可空、无默认值、无 parent 索引），并塞一行 NULL。
 *
 * 不手写 19 列的 DDL：把 `sqlite_master` 里那份建表语句改一处（列定义）再原地重建——真机上的老库就是
 * 这么来的，改一处比手抄 19 列更难漂。
 * @param path - 库路径。
 */
function degradeToNullable(path: string): void {
  const sqlite = new DatabaseSync(path);
  try {
    const created = String(
      rowOf(sqlite.prepare("SELECT sql FROM sqlite_master WHERE name = 't_sessions'").get())["sql"],
    );
    const oldSql = created.replace(
      /"f_parent_session"\s+text\s+NOT NULL\s+DEFAULT\s+''/iu,
      '"f_parent_session" text',
    );
    expect(oldSql, "建表语句里找不到 parent 列定义（形状变了就改这条用例）").not.toBe(created);
    sqlite.exec("DROP INDEX IF EXISTS " + PARENT_INDEX);
    sqlite.exec(oldSql.replace('CREATE TABLE "t_sessions"', 'CREATE TABLE "t_sessions_old"'));
    sqlite.exec('INSERT INTO "t_sessions_old" SELECT * FROM "t_sessions"');
    sqlite.exec('DROP TABLE "t_sessions"');
    sqlite.exec('ALTER TABLE "t_sessions_old" RENAME TO "t_sessions"');
    // 一行「没有父但老库存成了 NULL」的数据。
    sqlite
      .prepare(
        "INSERT INTO \"t_sessions\" (f_session_id, f_head_event_id, f_head_sequence, f_version, f_created_at, f_parent_session, f_incarnation, f_revision) VALUES (?, '', -1, 1, 1, NULL, ?, 1)",
      )
      .run("legacy-null-parent", "legacy-null-parent");
    // 擦掉这条迁移的账本：下次打开时它要重跑。
    sqlite.exec("DELETE FROM t_schema_migrations WHERE f_id = '" + MIGRATION_ID + "'");
  } finally {
    sqlite.close();
  }
}

async function freshPath(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "rdb-parent-column-"));
  return join(dir, "sessions.sqlite");
}

describe("f_parent_session 的列形状", () => {
  test("新库建表就是 NOT NULL DEFAULT ''，四条索引都在", async () => {
    const path = await freshPath();
    const mounted = await mount({ config: { type: "sqlite", path } });
    try {
      await mounted.persistence.list({});
    } finally {
      await mounted.dispose();
    }
    const sqlite = new DatabaseSync(path);
    try {
      const column = columnOf(sqlite, "f_parent_session");
      expect(column?.notnull, "notnull=1").toBe(1);
      expect(column?.dflt_value, "默认是空串").toBe("''");
      expect(indexNamesOf(sqlite)).toEqual([
        "idx_sessions_archived_at",
        "idx_sessions_last_event_at",
        PARENT_INDEX,
        "idx_sessions_title",
      ]);
    } finally {
      sqlite.close();
    }
  });

  test("老库（可空 + NULL 行）打开即迁移：列变 NOT NULL、NULL 变空串、索引补齐；再打开一次是 no-op", async () => {
    const path = await freshPath();
    const seed = await mount({ config: { type: "sqlite", path } });
    try {
      await seed.persistence.list({});
    } finally {
      await seed.dispose();
    }
    degradeToNullable(path);

    const first = await mount({ config: { type: "sqlite", path } });
    try {
      await first.persistence.list({});
    } finally {
      await first.dispose();
    }
    const sqlite = new DatabaseSync(path);
    try {
      const column = columnOf(sqlite, "f_parent_session");
      expect(column?.notnull, "迁移之后 NOT NULL").toBe(1);
      expect(column?.dflt_value).toBe("''");
      expect(indexNamesOf(sqlite), "四条索引重建齐全").toContain(PARENT_INDEX);
      const legacy = rowOf(
        sqlite
          .prepare(
            "SELECT f_parent_session FROM t_sessions WHERE f_session_id = 'legacy-null-parent'",
          )
          .get(),
      );
      expect(legacy["f_parent_session"], "NULL 折成空串").toBe("");
    } finally {
      sqlite.close();
    }

    // 第二次打开：列已合规 → 不重建（表还是那张表，数据原样）。
    const second = await mount({ config: { type: "sqlite", path } });
    try {
      await second.persistence.list({});
    } finally {
      await second.dispose();
    }
    const again = new DatabaseSync(path);
    try {
      expect(columnOf(again, "f_parent_session")?.notnull).toBe(1);
      expect(
        Number(rowOf(again.prepare("SELECT COUNT(*) AS n FROM t_sessions").get())["n"]),
        "数据没丢",
      ).toBeGreaterThanOrEqual(1);
    } finally {
      again.close();
    }
  });

  test("按 f_parent_session 查走 idx_sessions_parent_session（加了索引要真的生效）", async () => {
    const path = await freshPath();
    const mounted = await mount({ config: { type: "sqlite", path } });
    try {
      await mounted.persistence.list({});
    } finally {
      await mounted.dispose();
    }
    const sqlite = new DatabaseSync(path);
    try {
      const plan = sqlite
        .prepare(
          "EXPLAIN QUERY PLAN SELECT f_session_id FROM t_sessions WHERE f_parent_session = 'x'",
        )
        .all()
        .map((value) => String(rowOf(value)["detail"]))
        .join(" | ");
      expect(plan, "计划里要点名这条索引").toContain(PARENT_INDEX);
    } finally {
      sqlite.close();
    }
  });
});
