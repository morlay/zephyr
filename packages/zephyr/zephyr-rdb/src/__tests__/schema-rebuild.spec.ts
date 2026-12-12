import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  createDialect,
  defineTable,
  ensureSchema,
  fragment,
  openDatabase,
  planSchema,
  rebuildStatements,
  shapeReader,
  wrapDatabase,
  type Database,
  type TableShape,
} from "@morlay/zephyr-rdb";

// 判据的来源：「表定义改了 → `ensureSchema` 自己算出要重建」必须成立，业务侧一行 DDL 都不写。
// 老形状的库（表内 UNIQUE 只有两列）跑一次结构对齐，唯一约束要变成三列、行与主键不变，再跑一次是空的。
const wideBefore = defineTable({
  name: "t_wide",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    f_owner: { type: "text", notNull: true },
    f_key: { type: "text", notNull: true },
    f_note: { type: "text" },
  },
  indexes: { idx_wide_owner: { columns: ["f_owner"] } },
  uniques: { uq_wide: { columns: ["f_owner", "f_key"] } },
});

const wideAfter = defineTable({
  ...wideBefore,
  uniques: { uq_wide: { columns: ["f_owner", "f_key", "f_note"] } },
});

async function uniqueIndexColumns(database: Database, table: string): Promise<string[][]> {
  const indexes = await database.read<{ name: string; unique: number; origin: string }>(
    fragment(`PRAGMA index_list("${table}")`),
  );
  const columns: string[][] = [];
  for (const index of indexes) {
    if (index.unique !== 1 || index.origin !== "u") continue;
    const info = await database.read<{ name: string }>(
      fragment(`PRAGMA index_info("${index.name}")`),
    );
    columns.push(info.map((row) => row.name));
  }
  return columns;
}

describe("表定义改了 → 自动重建（SQLite）", () => {
  test("表内 UNIQUE 的列变了：整表重写一次，行与主键不变，再跑一次为空", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      await ensureSchema(database, [wideBefore]);
      for (const [owner, key, note] of [
        ["a", "1", "n1"],
        ["a", "2", "n2"],
        ["b", "1", "n3"],
      ]) {
        await database.run(
          fragment('INSERT INTO "t_wide" ("f_owner", "f_key", "f_note") VALUES (?, ?, ?)', [
            owner,
            key,
            note,
          ]),
        );
      }
      expect(await uniqueIndexColumns(database, "t_wide")).toEqual([["f_owner", "f_key"]]);

      const result = await ensureSchema(database, [wideAfter]);
      // 唯一约束那条漂移不再报：它已经由重建解决；其余的 change 也一并跳过（先补列再重建是白做）。
      expect(result.drift).toEqual([]);
      expect(result.statements).toEqual([
        'CREATE TABLE IF NOT EXISTS "t_wide__rebuild" (\n  "f_id" INTEGER PRIMARY KEY AUTOINCREMENT,\n  "f_owner" TEXT NOT NULL,\n  "f_key" TEXT NOT NULL,\n  "f_note" TEXT,\n  CONSTRAINT "uq_wide" UNIQUE ("f_owner", "f_key", "f_note")\n)',
        'INSERT INTO "t_wide__rebuild" ("f_id", "f_owner", "f_key", "f_note") SELECT "f_id", "f_owner", "f_key", "f_note" FROM "t_wide"',
        'DROP TABLE "t_wide"',
        'ALTER TABLE "t_wide__rebuild" RENAME TO "t_wide"',
        'CREATE INDEX IF NOT EXISTS "idx_wide_owner" ON "t_wide" ("f_owner")',
      ]);

      // 行数与 f_id 不变，暂存表没留下。
      const rows = await database.read<{ f_id: number; f_owner: string; f_key: string }>(
        fragment('SELECT "f_id", "f_owner", "f_key" FROM "t_wide" ORDER BY "f_id"'),
      );
      expect(rows.map((row) => row.f_id)).toEqual([1, 2, 3]);
      expect(rows.map((row) => `${row.f_owner}${row.f_key}`)).toEqual(["a1", "a2", "b1"]);
      expect(await database.objectNames()).not.toContain("t_wide__rebuild");

      // 唯一约束真的变成三元：两列相同、第三列不同能进；三列全同不行。
      expect(await uniqueIndexColumns(database, "t_wide")).toEqual([
        ["f_owner", "f_key", "f_note"],
      ]);
      await database.run(
        fragment('INSERT INTO "t_wide" ("f_owner", "f_key", "f_note") VALUES (?, ?, ?)', [
          "a",
          "1",
          "other",
        ]),
      );
      await expect(
        database.run(
          fragment('INSERT INTO "t_wide" ("f_owner", "f_key", "f_note") VALUES (?, ?, ?)', [
            "a",
            "1",
            "n1",
          ]),
        ),
      ).rejects.toThrow(/UNIQUE/u);

      // 幂等：形状已经等于定义，什么都不做。
      expect(await ensureSchema(database, [wideAfter])).toEqual({ statements: [], drift: [] });
    } finally {
      await database.close();
    }
  });
}); // 索引的来历（`origin`）是「能不能 `DROP INDEX` 修」的唯一判据：读错了要么误报、要么白付一次整表重写。
describe("IndexShape.origin", () => {
  test("SQLite：表内 UNIQUE 是 constraint、CREATE UNIQUE INDEX 是 index、主键是 primary-key", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      await database.run(
        fragment(
          'CREATE TABLE "t_origin" ("f_a" TEXT NOT NULL, "f_b" TEXT NOT NULL, "f_c" TEXT NOT NULL, "f_d" TEXT NOT NULL, UNIQUE ("f_a", "f_b"), PRIMARY KEY ("f_c", "f_d"))',
        ),
      );
      await database.run(fragment('CREATE UNIQUE INDEX "uq_origin_a" ON "t_origin" ("f_a")'));
      await database.run(fragment('CREATE INDEX "idx_origin_b" ON "t_origin" ("f_b")'));

      const shape = await database.dialect.readShape(shapeReader(database), "t_origin");
      const byColumns = new Map(
        [...(shape?.indexShapes ?? [])].map(([, index]) => [index.columns.join(","), index.origin]),
      );
      expect(byColumns.get("f_a,f_b")).toBe("constraint");
      expect(byColumns.get("f_c,f_d")).toBe("primary-key");
      expect(byColumns.get("f_a")).toBe("index");
      expect(byColumns.get("f_b")).toBe("index");
    } finally {
      await database.close();
    }
  });

  // 没有 PG 实例时用脚本化的执行面验映射：`pg_index` 的行怎么落到三种 `origin`（真库用例在 `pg.spec.ts` 的门后面）。
  test("PostgreSQL：主键 → primary-key、有 UNIQUE 约束行 → constraint、其余是 index", async () => {
    const texts: string[] = [];
    const database = wrapDatabase("postgres", {
      schema: "dsh_test",
      async *iterate(text: string) {
        texts.push(text);
        if (text.includes("information_schema.columns")) {
          yield {
            column_name: "f_id",
            data_type: "integer",
            is_nullable: "NO",
            column_default: null,
          };
          return;
        }
        if (text.includes("pg_index")) {
          // 顺序与读结构的 SQL 一致（`ORDER BY i.relname, s.pos`）。
          yield {
            index_name: "idx_origin_a",
            is_unique: false,
            is_primary: false,
            unique_constraint: null,
            column_name: "f_a",
            position: 0,
          };
          yield {
            index_name: "t_origin_pkey",
            is_unique: true,
            is_primary: true,
            unique_constraint: null,
            column_name: "f_id",
            position: 0,
          };
          yield {
            index_name: "uq_origin_a",
            is_unique: true,
            is_primary: false,
            unique_constraint: "u",
            column_name: "f_b",
            position: 0,
          };
          yield {
            index_name: "uq_origin_a",
            is_unique: true,
            is_primary: false,
            unique_constraint: "u",
            column_name: "f_c",
            position: 1,
          };
        }
      },
      async run() {},
    });

    const shape = await database.dialect.readShape(shapeReader(database), "t_origin", "dsh_test");
    expect(shape?.indexShapes?.get("t_origin_pkey")).toEqual({
      columns: ["f_id"],
      unique: true,
      origin: "primary-key",
    });
    // 多列的约束索引按 `position` 拼回来（列顺序也是等价判据的一部分）。
    expect(shape?.indexShapes?.get("uq_origin_a")).toEqual({
      columns: ["f_b", "f_c"],
      unique: true,
      origin: "constraint",
    });
    expect(shape?.indexShapes?.get("idx_origin_a")?.origin).toBe("index");
    // 来历来自约束表：没有 `pg_constraint` 那一列就分不出「表内约束」与「独立唯一索引」。
    expect(
      texts.some((text) => text.includes("pg_constraint") && text.includes("contype = 'u'")),
    ).toBe(true);
  });
});

describe("重建的判定（planSchema 纯函数）", () => {
  const pairs = defineTable({
    name: "t_pairs",
    columns: {
      f_id: { type: "serial", primaryKey: true },
      f_a: { type: "text", notNull: true },
      f_b: { type: "text", notNull: true },
      f_c: { type: "text", notNull: true },
    },
    uniques: { uq_pairs: { columns: ["f_a", "f_b", "f_c"] } },
  });
  const dialect = createDialect("sqlite");

  test("库里有约束形态的唯一条目，且列不同：产出 rebuild-table，并跳过该表其余 change", () => {
    const shape: TableShape = {
      // 定义里多一列 f_c：正常路径会先补一次列——重建时这一步必须跳过（补完再重写是白做）。
      columns: new Set(["f_id", "f_a", "f_b"]),
      indexes: new Set(["sqlite_autoindex_t_pairs_1"]),
      indexShapes: new Map([
        [
          "sqlite_autoindex_t_pairs_1",
          { columns: ["f_a", "f_b"], unique: true, origin: "constraint" },
        ],
      ]),
    };
    const plan = planSchema(dialect, [pairs], new Map([["t_pairs", shape]]));
    expect(plan.drift).toEqual([]);
    expect(plan.changes.map((change) => change.kind)).toEqual(["rebuild-table"]);
    const [change] = plan.changes;
    // 只搬旧表真有的列（f_c 由新表的定义补）。
    expect(change?.statements?.[1]).toContain(
      'INSERT INTO "t_pairs__rebuild" ("f_id", "f_a", "f_b")',
    );
  });

  test("PostgreSQL 原地重建与普通补列一样拒绝没有默认值的 NOT NULL 新列", () => {
    const shape: TableShape = {
      columns: new Set(["f_id", "f_a", "f_b"]),
      indexes: new Set(["uq_pairs"]),
      indexShapes: new Map([
        ["uq_pairs", { columns: ["f_a", "f_b"], unique: true, origin: "constraint" }],
      ]),
    };
    const shapes = new Map([[pairs.name, shape]]);
    expect(() => planSchema(createDialect("postgres"), [pairs], shapes)).toThrow(
      "cannot add NOT NULL column 't_pairs.f_c' without a default",
    );
  });

  test("库里的唯一索引是独立 CREATE UNIQUE INDEX（能 drop）：保持重建索引，不整表重写", () => {
    const shape: TableShape = {
      columns: new Set(["f_id", "f_a", "f_b", "f_c"]),
      indexes: new Set(["uq_pairs"]),
      indexShapes: new Map([
        ["uq_pairs", { columns: ["f_a", "f_b"], unique: true, origin: "index" }],
      ]),
    };
    const plan = planSchema(dialect, [pairs], new Map([["t_pairs", shape]]));
    expect(plan.changes.map((change) => change.kind)).toEqual(["drop-index", "create-index"]);
    expect(plan.drift.map((entry) => [entry.kind, entry.fix])).toEqual([["index-columns", "auto"]]);
  });

  test("主键索引（origin = primary-key）不算唯一约束：仍走「补一个唯一索引」，不重写表", () => {
    const shape: TableShape = {
      columns: new Set(["f_id", "f_a", "f_b", "f_c"]),
      indexes: new Set(["sqlite_autoindex_t_pairs_1"]),
      indexShapes: new Map([
        [
          "sqlite_autoindex_t_pairs_1",
          { columns: ["f_a", "f_b"], unique: true, origin: "primary-key" },
        ],
      ]),
    };
    const plan = planSchema(dialect, [pairs], new Map([["t_pairs", shape]]));
    expect(plan.changes.map((change) => change.kind)).toEqual(["create-index"]);
    expect(plan.drift.map((entry) => [entry.kind, entry.fix])).toEqual([
      ["missing-unique", "auto"],
    ]);
  });

  test("库里还有定义之外的列：默认不重建（只报 manual），开了 allowDestructive 才重写", () => {
    const shape: TableShape = {
      columns: new Set(["f_id", "f_a", "f_b", "f_c", "f_legacy"]),
      indexes: new Set(["sqlite_autoindex_t_pairs_1"]),
      indexShapes: new Map([
        [
          "sqlite_autoindex_t_pairs_1",
          { columns: ["f_a", "f_b"], unique: true, origin: "constraint" },
        ],
      ]),
    };
    const blocked = planSchema(dialect, [pairs], new Map([["t_pairs", shape]]));
    expect(blocked.changes).toEqual([]);
    expect(blocked.drift.map((entry) => [entry.kind, entry.fix])).toEqual([
      ["missing-unique", "manual"],
    ]);
    expect(blocked.drift[0]?.detail).toContain("f_legacy");
    expect(blocked.drift[0]?.detail).toContain("allowDestructive");

    const allowed = planSchema(dialect, [pairs], new Map([["t_pairs", shape]]), {
      allowDestructive: true,
    });
    expect(allowed.drift).toEqual([]);
    expect(allowed.changes.map((change) => change.kind)).toEqual(["rebuild-table"]);
    // 重写会按定义建表：那一列就没了（所以默认必须由人显式打开）。
    expect(allowed.changes[0]?.statements?.[1]).not.toContain("f_legacy");
  });

  test("暂存表名按表区分，并避开库里已有的同名表", () => {
    const shapes = new Map<string, TableShape | undefined>([
      [
        "t_pairs",
        {
          columns: new Set(["f_id", "f_a", "f_b", "f_c"]),
          indexes: new Set(["sqlite_autoindex_t_pairs_1"]),
          indexShapes: new Map([
            [
              "sqlite_autoindex_t_pairs_1",
              { columns: ["f_a", "f_b"], unique: true, origin: "constraint" },
            ],
          ]),
        },
      ],
    ]);
    const plan = planSchema(dialect, [pairs], shapes, {
      tables: ["t_pairs", "t_pairs__rebuild"],
    });
    expect(plan.changes[0]?.statements?.[0]).toContain(
      'CREATE TABLE IF NOT EXISTS "t_pairs__rebuild_2"',
    );
  });
});
// PostgreSQL 不用重写表（`ALTER TABLE … DROP/ADD CONSTRAINT` 就够），但同一份判定要覆盖它的等价路径：
// 这里用脚本化的执行面（不连库）把那条路径的语句钉住——`pg.spec.ts` 的真库用例另在 `TEST_PG_URL` 门后面。
describe("表定义改了 → 等价路径（PostgreSQL）", () => {
  test("表内 UNIQUE 改列且缺列：先补列，再建索引和约束，对齐后不再变更", () => {
    const dialect = createDialect("postgres");
    const table = defineTable({
      ...wideBefore,
      columns: {
        ...wideBefore.columns,
        f_segment_id: { type: "integer" },
        f_deleted_at: { type: "bigint", notNull: true, default: 0 },
      },
      indexes: { idx_wide_segment: { columns: ["f_owner", "f_segment_id"] } },
      uniques: { uq_wide: { columns: ["f_owner", "f_key", "f_deleted_at"] } },
    });
    const before: TableShape = {
      columns: new Set(["f_id", "f_owner", "f_key", "f_note"]),
      indexes: new Set(["uq_wide"]),
      indexShapes: new Map([
        ["uq_wide", { columns: ["f_owner", "f_key"], unique: true, origin: "constraint" }],
      ]),
    };
    const plan = (shape: TableShape) =>
      planSchema(dialect, [table], new Map([[table.name, shape]]), { schema: "dsh_test" });
    const result = plan(before);
    expect(result.drift).toEqual([]);
    expect(result.changes.map((change) => change.kind)).toEqual(["rebuild-table"]);
    expect(result.changes[0]?.statements).toEqual([
      'ALTER TABLE "dsh_test"."t_wide" ADD COLUMN "f_segment_id" INTEGER',
      'ALTER TABLE "dsh_test"."t_wide" ADD COLUMN "f_deleted_at" BIGINT NOT NULL DEFAULT 0',
      'ALTER TABLE "dsh_test"."t_wide" DROP CONSTRAINT IF EXISTS "uq_wide"',
      'CREATE INDEX IF NOT EXISTS "idx_wide_segment" ON "dsh_test"."t_wide" ("f_owner", "f_segment_id")',
      'ALTER TABLE "dsh_test"."t_wide" ADD CONSTRAINT "uq_wide" UNIQUE ("f_owner", "f_key", "f_deleted_at")',
    ]);

    const after: TableShape = {
      columns: new Set([...before.columns, "f_segment_id", "f_deleted_at"]),
      indexes: new Set(["uq_wide", "idx_wide_segment"]),
      indexShapes: new Map([
        [
          "uq_wide",
          { columns: ["f_owner", "f_key", "f_deleted_at"], unique: true, origin: "constraint" },
        ],
        [
          "idx_wide_segment",
          { columns: ["f_owner", "f_segment_id"], unique: false, origin: "index" },
        ],
      ]),
    };
    expect(plan(after)).toEqual({ changes: [], drift: [] });
  });

  test("表内 UNIQUE 的列变了：删约束 + 补约束，不建暂存表", async () => {
    const applied: string[] = [];
    const script = {
      columns: [
        {
          column_name: "f_id",
          data_type: "integer",
          is_nullable: "NO",
          column_default: "nextval('t_wide_f_id_seq'::regclass)",
        },
        { column_name: "f_owner", data_type: "text", is_nullable: "NO", column_default: null },
        { column_name: "f_key", data_type: "text", is_nullable: "NO", column_default: null },
        { column_name: "f_note", data_type: "text", is_nullable: "YES", column_default: null },
      ],
      indexes: [
        {
          index_name: "t_wide_pkey",
          is_unique: true,
          is_primary: true,
          unique_constraint: null,
          column_name: "f_id",
          position: 0,
        },
        {
          index_name: "uq_wide",
          is_unique: true,
          is_primary: false,
          unique_constraint: "u",
          column_name: "f_owner",
          position: 0,
        },
        {
          index_name: "uq_wide",
          is_unique: true,
          is_primary: false,
          unique_constraint: "u",
          column_name: "f_key",
          position: 1,
        },
      ],
    };
    let database: Database;
    database = wrapDatabase("postgres", {
      schema: "dsh_test",
      async *iterate(text: string) {
        if (text.includes("information_schema.columns")) {
          yield* script.columns;
          return;
        }
        if (text.includes("pg_index")) {
          yield* script.indexes;
          return;
        }
        if (text.includes("information_schema.tables")) {
          yield { name: "t_wide" };
          return;
        }
        // 外键探测（pg_constraint）与其余探测：这版没有外键。
      },
      async run(text: string) {
        applied.push(text);
      },
      transaction: (fn) => fn(database),
    });

    const result = await ensureSchema(database, [wideAfter]);
    expect(result.drift).toEqual([]);
    expect(applied).toEqual([
      'ALTER TABLE "dsh_test"."t_wide" DROP CONSTRAINT IF EXISTS "uq_wide"',
      'CREATE INDEX IF NOT EXISTS "idx_wide_owner" ON "dsh_test"."t_wide" ("f_owner")',
      'ALTER TABLE "dsh_test"."t_wide" ADD CONSTRAINT "uq_wide" UNIQUE ("f_owner", "f_key", "f_note")',
    ]);
    expect(result.statements).toEqual(applied);
    // 没有 SQLite 那条整表重写的路径：不建暂存表、不搬数据。
    expect(applied.some((text) => text.includes("__rebuild"))).toBe(false);
    expect(applied.some((text) => text.startsWith("INSERT INTO"))).toBe(false);
  });
});
// 脚本化的 SQLite 执行面：只回答结构探测要问的那几句，把「读」与「写」按发生次序记进同一条 log。
// 用它是因为「抬 `busy_timeout` / 恢复」是会话级副作用，真库上看不到次序。
function scriptedSqlite(script: {
  readonly columns: readonly unknown[];
  readonly indexes: readonly unknown[];
  readonly indexInfo: Readonly<Record<string, readonly unknown[]>>;
}): { database: Database; log: string[] } {
  const log: string[] = [];
  let database: Database;
  database = wrapDatabase("sqlite", {
    async *iterate(text: string) {
      log.push(text);
      if (text.includes("sqlite_master")) {
        if (text.includes("NOT LIKE")) {
          yield { name: "t_wide" };
          return;
        }
        if (text.includes("SELECT sql")) {
          yield { sql: 'CREATE TABLE "t_wide" ("f_id" INTEGER PRIMARY KEY AUTOINCREMENT)' };
          return;
        }
        yield { name: "t_wide" };
        return;
      }
      if (text.startsWith("PRAGMA busy_timeout")) {
        // 真驱动回的列名是 `timeout`（不是 `busy_timeout`）：脚本面照这个事实来。
        yield { timeout: 5000 };
        return;
      }
      if (text.startsWith("PRAGMA table_info")) {
        yield* script.columns;
        return;
      }
      if (text.startsWith("PRAGMA index_list")) {
        yield* script.indexes;
        return;
      }
      const info = /^PRAGMA index_info\("(?<name>[^"]+)"\)$/u.exec(text);
      if (info !== null) {
        yield* script.indexInfo[info.groups?.["name"] ?? ""] ?? [];
      }
    },
    async run(text: string) {
      log.push(text);
    },
    transaction: (fn) => fn(database),
  });
  return { database, log };
}

const wideColumns: readonly unknown[] = [
  { name: "f_id", type: "INTEGER", notnull: 0, dflt_value: null },
  { name: "f_owner", type: "TEXT", notnull: 1, dflt_value: null },
  { name: "f_key", type: "TEXT", notnull: 1, dflt_value: null },
  { name: "f_note", type: "TEXT", notnull: 0, dflt_value: null },
];

// 一次整表复制期间，另一实例的写会撞 SQLITE_BUSY：重建那一轮必须把锁等待抬起来，跑完恢复原值。
describe("重建那一轮的锁等待", () => {
  test("有 rebuild-table：先抬高 busy_timeout，重建跑完恢复原值", async () => {
    const { database, log } = scriptedSqlite({
      columns: wideColumns,
      indexes: [{ name: "sqlite_autoindex_t_wide_1", unique: 1, origin: "u" }],
      indexInfo: { sqlite_autoindex_t_wide_1: [{ name: "f_owner" }, { name: "f_key" }] },
    });

    const result = await ensureSchema(database, [wideAfter]);
    expect(result.drift).toEqual([]);
    expect(log.filter((text) => text.includes("busy_timeout"))).toEqual([
      "PRAGMA busy_timeout",
      "PRAGMA busy_timeout = 60000",
      "PRAGMA busy_timeout = 5000",
    ]);
    // 次序：抬在第一条重建 DDL 之前，恢复在最后一条之后。
    const raised = log.indexOf("PRAGMA busy_timeout = 60000");
    const restored = log.indexOf("PRAGMA busy_timeout = 5000");
    const created = log.findIndex((text) =>
      text.startsWith('CREATE TABLE IF NOT EXISTS "t_wide__rebuild"'),
    );
    const renamed = log.findIndex(
      (text) => text.startsWith("ALTER TABLE") && text.includes("RENAME TO"),
    );
    expect(created).toBeGreaterThan(-1);
    expect(raised).toBeLessThan(created);
    expect(restored).toBeGreaterThan(renamed);
  });

  test("没有重建的一轮不碰它：会话级设置不该每次打开都改一次", async () => {
    const { database, log } = scriptedSqlite({
      columns: wideColumns,
      indexes: [
        { name: "sqlite_autoindex_t_wide_1", unique: 1, origin: "u" },
        { name: "idx_wide_owner", unique: 0, origin: "c" },
      ],
      indexInfo: {
        sqlite_autoindex_t_wide_1: [{ name: "f_owner" }, { name: "f_key" }, { name: "f_note" }],
        idx_wide_owner: [{ name: "f_owner" }],
      },
    });

    expect(await ensureSchema(database, [wideAfter])).toEqual({ statements: [], drift: [] });
    expect(log.some((text) => text.includes("busy_timeout"))).toBe(false);
  });

  // 上面两条用脚本面看次序，这条看真驱动：`PRAGMA busy_timeout` 回的列叫 `timeout`（不是 PRAGMA 名），
  // 按名字取值会让「抬」永远读不到原值、也就永远不抬——真库这条才抓得住。
  test("真库：抬过之后回到原值", async () => {
    const database = await openDatabase({
      dialect: "sqlite",
      path: ":memory:",
      busyTimeout: 1234,
    });
    try {
      await ensureSchema(database, [wideBefore]);
      expect(await database.sqlitePragma("busy_timeout")).toBe(1234);
      // 两列 → 三列：这一轮要整表重写。
      await ensureSchema(database, [wideAfter]);
      expect(await database.sqlitePragma("busy_timeout")).toBe(1234);
    } finally {
      await database.close();
    }
  });
});
// 「显式点名重建」的口子：判定留在业务侧（`parent-session-not-null` / `drop-foreign-keys`），语句生成与两方言的
// 等价路径留在这里。`selectOf` 是「搬数据时把老值折一下」的唯一一位。
describe("显式点名重建：rebuildStatements 的 selectOf", () => {
  const sqlite = createDialect("sqlite");
  const table = defineTable({
    name: "t_pairs",
    columns: {
      f_id: { type: "serial", primaryKey: true },
      f_a: { type: "text", notNull: true },
      f_b: { type: "text", notNull: true },
      f_c: { type: "text", notNull: true },
    },
    uniques: { uq_pairs: { columns: ["f_a", "f_b", "f_c"] } },
  });
  const shape: TableShape = {
    columns: new Set(["f_id", "f_a", "f_b", "f_c"]),
    indexes: new Set(["sqlite_autoindex_t_pairs_1"]),
    indexShapes: new Map([
      [
        "sqlite_autoindex_t_pairs_1",
        { columns: ["f_a", "f_b"], unique: true, origin: "constraint" },
      ],
    ]),
  };

  test("缺省：源表达式就是同名列", () => {
    const statements = rebuildStatements(sqlite, table, shape);
    expect(statements[1]).toBe(
      'INSERT INTO "t_pairs__rebuild" ("f_id", "f_a", "f_b", "f_c") SELECT "f_id", "f_a", "f_b", "f_c" FROM "t_pairs"',
    );
  });

  test("selectOf 换掉某一列的源表达式", () => {
    const statements = rebuildStatements(sqlite, table, shape, {
      selectOf: (column) => (column === "f_b" ? `COALESCE("f_b", '')` : sqlite.quote(column)),
    });
    expect(statements[1]).toContain(`SELECT "f_id", "f_a", COALESCE("f_b", ''), "f_c"`);
  });

  test("PostgreSQL：外键在重建时一并摘掉；不搬数据所以不认 selectOf", () => {
    const statements = rebuildStatements(
      createDialect("postgres"),
      table,
      { ...shape, foreignKeys: ["fk_pairs_a"] },
      { schema: "dsh_test", selectOf: () => "never" },
    );
    expect(statements).toContain(
      'ALTER TABLE "dsh_test"."t_pairs" DROP CONSTRAINT IF EXISTS "fk_pairs_a"',
    );
    expect(
      statements.some((text) => text.startsWith("INSERT INTO")),
      "PG 那条分支不搬数据",
    ).toBe(false);
  });
});
