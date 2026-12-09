import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  defineTable,
  ensureSchema,
  fragment,
  openDatabase,
  wrapDatabase,
  type Database,
} from "@morlay/zephyr-rdb";

const items = defineTable({
  name: "t_items",
  columns: {
    f_id: { type: "serial", primaryKey: true },
    f_owner: { type: "text", notNull: true },
  },
});

describe("EXPLAIN", () => {
  test("SQLite 取 detail 列", async () => {
    const database = await openDatabase({ dialect: "sqlite", path: ":memory:" });
    try {
      await ensureSchema(database, [items]);
      const plan = await database.explain(fragment('SELECT * FROM "t_items"'));
      expect(plan.length).toBeGreaterThan(0);
      expect(plan.join("\n")).toMatch(/SCAN|SEARCH/u);
    } finally {
      await database.close();
    }
  });

  test("PostgreSQL 取 QUERY PLAN 列并带方言前缀", async () => {
    const statements: string[] = [];
    let database!: Database;
    database = wrapDatabase("postgres", {
      async *iterate(text) {
        statements.push(text);
        yield { "QUERY PLAN": "Seq Scan on t_items" };
      },
      async run() {},
      transaction: (fn) => fn(database),
    });
    await expect(database.explain(fragment('SELECT * FROM "t_items"'))).resolves.toEqual([
      "Seq Scan on t_items",
    ]);
    expect(statements[0]).toBe('EXPLAIN (FORMAT TEXT) SELECT * FROM "t_items"');
  });
});
