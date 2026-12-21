// 表达式索引（`IndexDef.expression`，如 `lower(f_title)`）：DDL 原样进表达式、两方言读回后按规范文本
// 比对，漂移可自动重建；SQLite 上 `lower(f_title)` 的范围查询要真的用上这条索引。
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  createDialect,
  createIndexSql,
  defineTable,
  ensureSchema,
  fragment,
  openDatabase,
  shapeReader,
  type Database,
} from "@morlay/zephyr-rdb";

const sessions = defineTable({
  name: "t_sessions",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    f_title: { type: "text" },
  },
  indexes: { idx_sessions_title: { expression: "lower(f_title)" } },
});

/** 一条要答复的查询计划（SQLite 的 `EXPLAIN QUERY PLAN` 的 detail 列）。 */
async function planDetail(database: Database, sql: string): Promise<string> {
  const rows = await database.read<{ detail: string }>(fragment(`EXPLAIN QUERY PLAN ${sql}`));
  return rows.map((row) => row.detail).join(" | ");
}

describe("表达式索引", () => {
  test("defineTable 校验：columns 与 expression 二选一，且都不能为空", () => {
    expect(() =>
      defineTable({
        name: "t_bad",
        columns: { f_title: { type: "text" } },
        indexes: { idx_bad: {} },
      }),
    ).toThrow(/exactly one of columns or expression/u);
    expect(() =>
      defineTable({
        name: "t_bad",
        columns: { f_title: { type: "text" } },
        indexes: { idx_bad: { columns: ["f_title"], expression: "lower(f_title)" } },
      }),
    ).toThrow(/exactly one of columns or expression/u);
    expect(() =>
      defineTable({
        name: "t_bad",
        columns: { f_title: { type: "text" } },
        indexes: { idx_bad: { expression: "  " } },
      }),
    ).toThrow(/empty expression/u);
    expect(() =>
      defineTable({
        name: "t_bad",
        columns: { f_title: { type: "text" } },
        indexes: { idx_bad: { columns: [] } },
      }),
    ).toThrow(/empty columns list/u);
  });

  test("两方言的 DDL：表达式原样进括号，不加引号", () => {
    const sqlite = createDialect("sqlite");
    const postgres = createDialect("postgres");
    expect(
      createIndexSql(sqlite, sessions, "idx_sessions_title", { expression: "lower(f_title)" }),
    ).toBe('CREATE INDEX IF NOT EXISTS "idx_sessions_title" ON "t_sessions" (lower(f_title))');
    expect(
      createIndexSql(
        postgres,
        sessions,
        "idx_sessions_title",
        { expression: "lower(f_title)" },
        false,
        "dsh_test",
      ),
    ).toBe(
      'CREATE INDEX IF NOT EXISTS "idx_sessions_title" ON "dsh_test"."t_sessions" (lower(f_title))',
    );
  });

  test("SQLite：建索引、读回表达式、幂等，lower(f_title) 的范围查询用得上它", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      const created = await ensureSchema(database, [sessions]);
      expect(created.statements).toContain(
        'CREATE INDEX IF NOT EXISTS "idx_sessions_title" ON "t_sessions" (lower(f_title))',
      );
      expect(await ensureSchema(database, [sessions])).toEqual({ statements: [], drift: [] });

      const shape = await database.dialect.readShape(shapeReader(database), "t_sessions");
      const index = shape?.indexShapes?.get("idx_sessions_title");
      expect(index?.columns).toEqual([]);
      expect(index?.expression).toBe("lower(f_title)");
      expect(index?.unique).toBe(false);
      expect(index?.origin).toBe("index");

      // 销账判据：前缀段的范围比较真的走这条索引（不再是 SCAN）。
      const details = await planDetail(
        database,
        "SELECT f_id FROM t_sessions WHERE lower(f_title) >= 'a' AND lower(f_title) < 'b'",
      );
      expect(details).toContain("SEARCH t_sessions USING");
      expect(details).toContain("idx_sessions_title");
      expect(details).not.toContain("SCAN t_sessions");
    } finally {
      await database.close();
    }
  });

  test("漂移：同名索引的表达式变了 → 报 index-expression 并自动重建", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      await ensureSchema(database, [sessions]);
      await database.run(fragment('DROP INDEX "idx_sessions_title"'));
      await database.run(
        fragment('CREATE INDEX "idx_sessions_title" ON "t_sessions" (lower(f_title), f_title)'),
      );
      const result = await ensureSchema(database, [sessions]);
      expect(result.drift).toHaveLength(1);
      expect(result.drift[0]).toMatchObject({
        table: "t_sessions",
        kind: "index-expression",
        fix: "auto",
      });
      expect(result.statements).toEqual([
        'DROP INDEX IF EXISTS "idx_sessions_title"',
        'CREATE INDEX IF NOT EXISTS "idx_sessions_title" ON "t_sessions" (lower(f_title))',
      ]);
      expect(await ensureSchema(database, [sessions])).toEqual({ statements: [], drift: [] });
    } finally {
      await database.close();
    }
  });

  test("整表重建（SQLite）会把表达式索引按定义重建回来", async () => {
    const rebuildable = defineTable({
      name: "t_rebuilt",
      columns: {
        f_id: { type: "serial", primaryKey: true },
        f_title: { type: "text" },
        f_key: { type: "text" },
      },
      uniques: { uq_rebuilt_key: { columns: ["f_key"] } },
      indexes: { idx_rebuilt_title: { expression: "lower(f_title)" } },
    });
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      await ensureSchema(database, [rebuildable]);
      // 库里那条唯一约束是表内约束形态、列还不同 → 定义改了列，只能整表重写。
      await database.run(fragment('DROP TABLE "t_rebuilt"'));
      await database.run(
        fragment(
          'CREATE TABLE "t_rebuilt" ("f_id" INTEGER PRIMARY KEY AUTOINCREMENT, "f_title" TEXT, "f_key" TEXT, CONSTRAINT "uq_rebuilt_key" UNIQUE ("f_title"))',
        ),
      );
      const result = await ensureSchema(database, [rebuildable]);
      // 整表重写的语句序列里，表达式索引按定义重建（先建暂存表、换名、再补索引）。
      expect(
        result.statements.some((statement) => statement.includes('"t_rebuilt__rebuild"')),
      ).toBe(true);
      expect(result.statements).toContain(
        'CREATE INDEX IF NOT EXISTS "idx_rebuilt_title" ON "t_rebuilt" (lower(f_title))',
      );
      const shape = await database.dialect.readShape(shapeReader(database), "t_rebuilt");
      expect(shape?.indexShapes?.get("idx_rebuilt_title")?.expression).toBe("lower(f_title)");
    } finally {
      await database.close();
    }
  });
});
