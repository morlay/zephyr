// `t_sessions.f_parent_session` 从「可空」收敛成「NOT NULL DEFAULT ''」的老库判据。
//
// 夹具从**老形状**起步：用表定义生成的建表语句，只把这一列改回可空（老库就是这样），再塞一行 NULL。
// 列清单跟着定义走（定义加列时这里不会静默漏掉），而约束形状确实是旧的——这就是「老库升级」这条路。
import {
  createDialect,
  createTableSql,
  fragment,
  openDatabase,
  type Database,
} from "@morlay/zephyr-rdb";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { sessions } from "../entities/index.ts";
import { normalizeParentSessionColumn } from "../store/parent-session-not-null.ts";

const sqlite = createDialect("sqlite");

// 老形状：父会话列可空、没有默认值（其余按定义生成）。
function legacySessionsDdl(): string {
  const ddl = createTableSql(sqlite, sessions);
  const relaxed = ddl.replace(
    "\"f_parent_session\" TEXT NOT NULL DEFAULT ''",
    '"f_parent_session" TEXT',
  );
  if (relaxed === ddl) throw new Error("夹具没改成老形状：`f_parent_session` 的列定义变了");
  return relaxed;
}

async function parentColumn(
  database: Database,
): Promise<{ notnull: number; dflt_value: string | null }> {
  const rows = await database.read<{ name: string; notnull: number; dflt_value: string | null }>(
    fragment('PRAGMA table_info("t_sessions")'),
  );
  const column = rows.find((row) => row.name === "f_parent_session");
  if (column === undefined) throw new Error("没有 f_parent_session 列");
  return column;
}

describe("父会话列改成 NOT NULL DEFAULT ''（老库）", () => {
  test("老库的 NULL 折成空串、列变成 NOT NULL，再跑一次是 false", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      await database.run(fragment(legacySessionsDdl()));
      await database.run(
        fragment(
          'INSERT INTO "t_sessions" ("f_session_id", "f_head_event_id", "f_head_sequence", "f_version", "f_created_at", "f_parent_session", "f_incarnation", "f_revision") ' +
            "VALUES ('child', '', -1, 0, 1, 'parent', 'inc', 0), ('orphan', '', -1, 0, 2, NULL, 'inc', 0)",
        ),
      );
      expect((await parentColumn(database)).notnull, "老形状：可空").toBe(0);

      expect(await normalizeParentSessionColumn(database)).toBe(true);

      expect(await parentColumn(database), "列变成 NOT NULL DEFAULT ''").toMatchObject({
        notnull: 1,
        dflt_value: "''",
      });
      // 老库的 NULL 折成空串，有父的那行原样留着。
      const rows = await database.read<{ f_session_id: string; f_parent_session: string | null }>(
        fragment('SELECT "f_session_id", "f_parent_session" FROM "t_sessions" ORDER BY "f_id"'),
      );
      expect(rows.map((row) => [row.f_session_id, row.f_parent_session])).toEqual([
        ["child", "parent"],
        ["orphan", ""],
      ]);
      // 索引按定义重建了（重建表最容易丢的就是它）。
      const indexes = await database.read<{ name: string }>(
        fragment('PRAGMA index_list("t_sessions")'),
      );
      expect(indexes.map((row) => row.name)).toContain("idx_sessions_parent_session");
      // 幂等：形状已经合规就短路。
      expect(await normalizeParentSessionColumn(database)).toBe(false);
    } finally {
      await database.close();
    }
  });
});
