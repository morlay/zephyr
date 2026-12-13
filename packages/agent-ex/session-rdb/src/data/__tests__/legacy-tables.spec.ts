import { expect, test } from "@morlay/zephyr/testing";
import { wrapDatabase } from "@morlay/zephyr-rdb";
import { dropLegacyTables } from "../store/legacy-tables.ts";

test("PostgreSQL：旧表搬移检查、前后对账与删表只访问配置的 schema", async () => {
  const counts: string[] = [];
  const drops: string[] = [];
  const database = wrapDatabase("postgres", {
    schema: "dsh_test",
    async *iterate(text) {
      if (text.includes("information_schema.tables")) {
        yield { name: "t_storage_units" };
        yield { name: "__drizzle_migrations" };
        yield { name: 'u_demo_a"b' };
      } else if (text.startsWith("SELECT COUNT(*)")) {
        counts.push(text);
        yield { n: 1n };
      }
    },
    async run(text) {
      if (text.startsWith("DROP TABLE")) drops.push(text);
    },
  });

  await dropLegacyTables(database);

  // 漏掉任意一次限定，search_path 上的同名表就可能被计数或删除。
  for (const sql of counts) expect(sql).toContain('FROM "dsh_test".');
  expect(counts).toContain('SELECT COUNT(*) AS n FROM "dsh_test"."t_sessions"');
  expect(counts).toContain('SELECT COUNT(*) AS n FROM "dsh_test"."t_storage_units"');
  expect(counts).toContain('SELECT COUNT(*) AS n FROM "dsh_test"."units"');
  expect(counts).toContain('SELECT COUNT(*) AS n FROM "dsh_test"."u_demo_a""b"');
  expect(drops).toEqual([
    'DROP TABLE IF EXISTS "dsh_test"."t_storage_units"',
    'DROP TABLE IF EXISTS "dsh_test"."__drizzle_migrations"',
  ]);
});
