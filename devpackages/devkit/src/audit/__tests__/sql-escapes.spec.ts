// 「业务包不写 SQL」判据的自测：规则与基线的唯一 home 是 `../sql-escapes.ts`。
//
// 与 `deploy-values.spec.ts` 同口径：造**真的临时包树**（不假 fs），因为这条判据最容易放过东西的地方
// 正是「范围」——哪一层算、哪些目录跳过、测试文件排不排。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { isSqlEscapeCheckedPath, scanSqlEscapes, sqlEscapesOfFile } from "../sql-escapes.ts";

/**
 * 造一棵临时包树。
 * @param files 相对路径 → 内容。
 * @returns 树的根（绝对路径）。
 */
async function makeTree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "devkit-sql-escapes-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

describe("业务包不写 SQL", () => {
  test("`fragment()` 与 `raw()` 都算手写 SQL；别名导入之后的调用同样算", async () => {
    const root = await makeTree({
      "packages/agent-ex/session-rdb/src/data/store/migrate.ts": [
        'import { fragment, raw as native } from "@morlay/zephyr-rdb";',
        "export const a = () => fragment('ALTER TABLE t ADD COLUMN x integer');",
        "export const b = () => native('SELECT 1');",
      ].join("\n"),
    });
    const { violations } = await scanSqlEscapes(root);
    expect(violations.map((violation) => violation.file + ":" + String(violation.line))).toEqual([
      "packages/agent-ex/session-rdb/src/data/store/migrate.ts:2",
      "packages/agent-ex/session-rdb/src/data/store/migrate.ts:3",
    ]);
    // 报错要说清「该怎么改」，不然读者只知道红、不知道往哪走。
    expect(violations[0]?.why).toContain("planSchema");
  });

  test("只 import 不调用不报（没有产出任何 SQL）", async () => {
    const root = await makeTree({
      "packages/agent-ex/session-rdb/src/data/store/ports.ts": [
        'import type { Fragment } from "@morlay/zephyr-rdb";',
        "export type P = Fragment;",
      ].join("\n"),
    });
    const { violations } = await scanSqlEscapes(root);
    expect(violations).toEqual([]);
  });

  test("框架层与测试不在判据范围里（那两处的 SQL 是职责）", () => {
    expect(isSqlEscapeCheckedPath("packages/zephyr/zephyr-rdb/src/dialect.ts")).toBe(false);
    expect(isSqlEscapeCheckedPath("packages/agent-ex/session-rdb/src/data/store/x.ts")).toBe(true);
    expect(isSqlEscapeCheckedPath("packages/agent-ex/session-rdb/src/data/__tests__/x.spec.ts")).toBe(false);
    expect(isSqlEscapeCheckedPath("packages/agent-ex/session-rdb/dist/x.js")).toBe(false);
  });

  test("基线是精确数：多一处是违规、少一处是没跟上", async () => {
    const file = "packages/agent-ex/session-rdb/src/data/store/rewind-schema.ts";
    const text = (count: number): string =>
      Array.from({ length: count }, () => "export const q = () => fragment('SELECT 1');").join("\n");
    expect(await sqlEscapesOfFile(file, text(6))).toHaveLength(6);

    // 与基线同一个数：绿（真仓库里这一条就是靠它钉住的）。
    // 只断 `violations`：其它 10 条基线指向的文件不在这棵临时树里，必然进 `staleBaselines`。
    const same = await makeTree({ [file]: text(6) });
    expect((await scanSqlEscapes(same)).violations).toEqual([]);

    // 多一处：从第 7 行起报违规（前 6 行是基线）。
    const more = await makeTree({ [file]: text(7) });
    const over = await scanSqlEscapes(more);
    expect(over.violations.map((violation) => violation.line)).toEqual([7]);

    // 少一处：基线没跟上，也要红（「只降不升」的另一半）。
    const fewer = await makeTree({ [file]: text(5) });
    const under = await scanSqlEscapes(fewer);
    expect(under.violations).toEqual([]);
    expect(under.staleBaselines.some((entry) => entry.includes(file) && entry.includes("降到 5"))).toBe(true);
  });
});
