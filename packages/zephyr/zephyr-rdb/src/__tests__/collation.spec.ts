// 文本列的码点序（`ColumnDef.collate: "code-point"`）：前缀范围比较（`>= x AND < x||U+10FFFF`）只有在码点序下
// 两方言都读得出「以 x 开头」——PostgreSQL 默认 collation 下中文等非 ASCII 的排序不保证前缀成区间，
// 必须显式 `COLLATE "C"`；SQLite 的默认 collation（BINARY）本就是码点序。业务侧因此可以用同一份 SQL。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { createPostgresTestDatabase } from "@morlay/zephyr-rdb/testing";
import {
  createDialect,
  createTableSql,
  defineTable,
  ensureSchema,
  fragment,
  openDatabase,
  shapeReader,
  type Database,
  type TableShape,
} from "@morlay/zephyr-rdb";

const titles = defineTable({
  name: "t_titles",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    f_title: { type: "text", notNull: true },
    f_title_lower: { type: "text", notNull: true, collate: "code-point" },
  },
  indexes: { idx_titles_lower: { columns: ["f_title_lower"] } },
});

const titlesWithout = defineTable({
  name: "t_titles",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    f_title: { type: "text", notNull: true },
    f_title_lower: { type: "text", notNull: true },
  },
  indexes: { idx_titles_lower: { columns: ["f_title_lower"] } },
});

const addedBase = defineTable({
  name: "t_added",
  columns: { f_id: { type: "serial", primaryKey: true }, f_title: { type: "text" } },
});

const added = defineTable({
  name: "t_added",
  columns: {
    ...addedBase.columns,
    f_title_lower: { type: "text", collate: "code-point" },
  },
});

// 前缀范围：码点序下「以 prefix 开头」= `[prefix, prefix + U+10FFFF)`。
function prefixRange(prefix: string): [string, string] {
  return [prefix, prefix + "\u{10ffff}"];
}

async function matchingTitles(database: Database, prefix: string): Promise<string[]> {
  const [from, to] = prefixRange(prefix);
  const rows = await database.read<{ f_title: string }>(
    fragment(
      "SELECT f_title FROM t_titles WHERE f_title_lower >= ? AND f_title_lower < ? ORDER BY f_title",
      [from, to],
    ),
  );
  return rows.map((row) => row.f_title);
}

async function seedTitles(database: Database): Promise<void> {
  const table = titles.table(database);
  await table.insertMany([
    { f_title: "深水区报告", f_title_lower: "深水区报告" },
    { f_title: "Report A", f_title_lower: "report a" },
    { f_title: "Report B", f_title_lower: "report b" },
    { f_title: "Other", f_title_lower: "other" },
  ]);
}

function collationOf(shape: TableShape | undefined, column: string): string | undefined {
  return shape?.columnShapes?.get(column)?.collation;
}

describe("文本列的码点序（collate）", () => {
  test("defineTable 校验：只有 text 列能声明 collate", () => {
    expect(() =>
      defineTable({
        name: "t_bad",
        columns: { f_count: { type: "integer", collate: "code-point" } },
      }),
    ).toThrow(/declares a collation on a integer column/u);
  });

  test('两方言的 DDL：PostgreSQL 写 COLLATE "C"，SQLite 写 COLLATE BINARY', () => {
    const sqlite = createTableSql(createDialect("sqlite"), titles);
    const postgres = createTableSql(createDialect("postgres"), titles, "dsh_test");
    expect(sqlite).toContain('"f_title_lower" TEXT COLLATE BINARY NOT NULL');
    expect(postgres).toContain('"f_title_lower" TEXT COLLATE "C" NOT NULL');
  });

  test("SQLite：前缀范围命中「以 x 开头」，且走普通索引", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      const created = await ensureSchema(database, [titles]);
      expect(
        created.statements.some((statement) =>
          statement.includes('"f_title_lower" TEXT COLLATE BINARY NOT NULL'),
        ),
      ).toBe(true);
      expect(await ensureSchema(database, [titles])).toEqual({ statements: [], drift: [] });
      await seedTitles(database);

      expect(await matchingTitles(database, "深水")).toEqual(["深水区报告"]);
      expect(await matchingTitles(database, "report ")).toEqual(["Report A", "Report B"]);
      expect(await matchingTitles(database, "rep")).toEqual(["Report A", "Report B"]);

      const [from, to] = prefixRange("深水");
      const plan = await database
        .read<{ detail: string }>(
          fragment(
            "EXPLAIN QUERY PLAN SELECT f_id FROM t_titles WHERE f_title_lower >= ? AND f_title_lower < ?",
            [from, to],
          ),
        )
        .then((rows) => rows.map((row) => row.detail).join(" | "));
      expect(plan).toContain("SEARCH t_titles USING");
      expect(plan).toContain("idx_titles_lower");
    } finally {
      await database.close();
    }
  });

  test("SQLite：缺列补列带上 COLLATE BINARY", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      await ensureSchema(database, [addedBase]);
      const result = await ensureSchema(database, [added]);
      expect(result.drift).toEqual([]);
      expect(result.statements).toEqual([
        'ALTER TABLE "t_added" ADD COLUMN "f_title_lower" TEXT COLLATE BINARY',
      ]);
    } finally {
      await database.close();
    }
  });

  describe.skipIf(process.env.TEST_PG_URL === undefined)("PostgreSQL（真库）", () => {
    test("列读回 C，中文与英文的前缀范围都命中，且走普通索引", async () => {
      const temporary = await createPostgresTestDatabase();
      const database = await openDatabase({
        dialect: "postgres",
        connectionString: temporary.connectionString,
      });
      try {
        await ensureSchema(database, [titles]);
        const shape = await database.dialect.readShape(shapeReader(database), "t_titles", "public");
        expect(collationOf(shape, "f_title_lower")).toBe("C");
        expect(collationOf(shape, "f_title")).toBe("default");
        expect(collationOf(shape, "f_id")).toBeUndefined();
        expect(await ensureSchema(database, [titles])).toEqual({ statements: [], drift: [] });
        await seedTitles(database);

        expect(await matchingTitles(database, "深水")).toEqual(["深水区报告"]);
        expect(await matchingTitles(database, "report ")).toEqual(["Report A", "Report B"]);

        const [from, to] = prefixRange("深水");
        const plan = await database.transaction(async (tx) => {
          await tx.run(fragment("SET LOCAL enable_seqscan = off"));
          const rows = await tx.read<Record<string, string>>(
            fragment(
              "EXPLAIN SELECT f_id FROM t_titles WHERE f_title_lower >= ? AND f_title_lower < ?",
              [from, to],
            ),
          );
          return rows.map((row) => Object.values(row).join(" ")).join("\n");
        });
        expect(plan).toContain("idx_titles_lower");
      } finally {
        await database.close();
        await temporary.drop();
      }
    });

    test('漂移：库里同名列没有 COLLATE "C" → 报 column-collation（manual），不自动改', async () => {
      const temporary = await createPostgresTestDatabase();
      const database = await openDatabase({
        dialect: "postgres",
        connectionString: temporary.connectionString,
      });
      try {
        await ensureSchema(database, [titlesWithout]);
        const result = await ensureSchema(database, [titles]);
        expect(result.statements).toEqual([]);
        expect(result.drift).toEqual([
          {
            table: "t_titles",
            kind: "column-collation",
            fix: "manual",
            detail: "t_titles.f_title_lower: defined code-point collation, database has default",
          },
        ]);
      } finally {
        await database.close();
        await temporary.drop();
      }
    });

    test('缺列补列带上 COLLATE "C"', async () => {
      const temporary = await createPostgresTestDatabase();
      const database = await openDatabase({
        dialect: "postgres",
        connectionString: temporary.connectionString,
      });
      try {
        await ensureSchema(database, [addedBase]);
        const result = await ensureSchema(database, [added]);
        expect(result.drift).toEqual([]);
        expect(result.statements).toEqual([
          'ALTER TABLE "public"."t_added" ADD COLUMN "f_title_lower" TEXT COLLATE "C"',
        ]);
        const shape = await database.dialect.readShape(shapeReader(database), "t_added");
        expect(collationOf(shape, "f_title_lower")).toBe("C");
      } finally {
        await database.close();
        await temporary.drop();
      }
    });
  });
});
