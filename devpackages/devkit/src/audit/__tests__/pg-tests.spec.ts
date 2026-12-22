// PG 测试只在 zephyr-rdb：业务 / 扩展层的测试不许出现 `.pg.spec.` 或 PG 门控 / 连接。
// 咬的错误是「业务包手抄第二套 PG 断言」——口径一改只改得动一份，另一份漂成红的也没人发现。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { pgTestViolationsOf, scanPgTests } from "../pg-tests.ts";

const HOME = "packages/zephyr/zephyr-rdb/src/__tests__/pg.spec.ts";
const BIZ = "packages/agent-ex/session-rdb/src/admin/__tests__/search-filter.pg.spec.ts";

describe("PG 测试只在 zephyr-rdb", () => {
  test("zephyr-rdb 下的 PG 测试（`.pg.spec.`、TEST_PG_URL、PG 连接）都放行", () => {
    const source = [
      'const pgUrl = process.env["TEST_PG_URL"];',
      "const temporary = await createPostgresTestDatabase();",
      'openDatabase({ dialect: "postgres", connectionString: temporary.connectionString });',
    ].join("\n");
    expect(pgTestViolationsOf({ file: HOME, source })).toEqual([]);
  });

  test("业务包的 `.pg.spec.` 文件与 PG 门控 / 连接逐行报出", () => {
    const source = [
      'const pgUrl = process.env["TEST_PG_URL"];',
      'describe.skipIf(!pgUrl)("PG", () => { test("x", async () => {',
      "  const temporary = await createPostgresTestDatabase();",
      '  const db = wrapDatabase("postgres", {});',
      '  await openDatabase({ dialect: "postgres", connectionString: temporary.connectionString });',
      "}); });",
    ].join("\n");
    const violations = pgTestViolationsOf({ file: BIZ, source });
    // 文件名违规（无行号）在前，内容命中逐行在后。
    expect(violations.map((violation) => violation.line)).toEqual([undefined, 1, 3, 4, 5]);
    expect(violations[0]?.what).toContain(".pg.spec.");
    expect(violations[1]?.what).toBe('const pgUrl = process.env["TEST_PG_URL"];');
  });

  test("业务包的非 PG 测试（只用 SQLite 渲染器 / 建连接）不红", () => {
    const source = [
      'const db = wrapDatabase("sqlite", {});',
      'await openDatabase({ dialect: "sqlite", path: ":memory:" });',
    ].join("\n");
    const file = BIZ.replace(".pg.spec.", ".spec.");
    expect(pgTestViolationsOf({ file, source })).toEqual([]);
  });

  test("扫描只收测试文件、跳过产物与依赖目录", async () => {
    const root = await mkdtemp(join(tmpdir(), "devkit-pg-tests-"));
    onTestFinished(() => rm(root, { recursive: true, force: true }));
    const write = async (path: string, body: string) => {
      await mkdir(join(root, path, ".."), { recursive: true });
      await writeFile(join(root, path), body, "utf8");
    };
    await write("packages/a/b/src/__tests__/ok.spec.ts", "export {};\n");
    await write(
      "packages/a/b/src/__tests__/bad.pg.spec.ts",
      'const url = process.env["TEST_PG_URL"];\n',
    );
    await write("packages/a/b/src/other.ts", 'const dialect = "postgres";\n');
    await write(
      "packages/a/b/node_modules/x/src/__tests__/dep.pg.spec.ts",
      'const url = process.env["TEST_PG_URL"];\n',
    );
    await write(
      "packages/zephyr/zephyr-rdb/src/__tests__/pg.spec.ts",
      'const url = process.env["TEST_PG_URL"];\n',
    );

    const { files, violations } = await scanPgTests(root);
    // 只有三个测试文件进扫描（`other.ts` 与 `node_modules` 里的不算）。
    expect(files).toBe(3);
    expect(violations.map((violation) => violation.file)).toEqual([
      "packages/a/b/src/__tests__/bad.pg.spec.ts",
      "packages/a/b/src/__tests__/bad.pg.spec.ts",
    ]);
  });
});
