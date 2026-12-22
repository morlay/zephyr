// PostgreSQL 契约测试只住在框架层（`packages/zephyr/zephyr-rdb`）：业务 / 扩展层的测试不碰 PG。
//
// **为什么**：业务 SQL 要两方言同一份——大小写这类归一在写入时做（如标题搜索键 `f_title_lower`），
// 排序规则由列的 `collate: "code-point"` 声明（PG 发 `COLLATE "C"`、SQLite 默认 BINARY），方言差异只住在
// `zephyr-rdb` 的列 / 索引 / 渲染与它自己的 PG 契约用例里。业务包再写一套 `.pg.spec.ts`（`TEST_PG_URL` 门控）
// 就是第二份手抄的断言：口径一改只改得动一份，另一份漂成红的也没人看得见。
//
// **范围**：`packages/**` 的测试文件（`*.spec*.ts` / `*.spec*.tsx`）；生产代码里的 `config.type === "postgres"` 等
// 产品分支不在范围里。`packages/zephyr/zephyr-rdb/**` 是唯一 home。
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

// PostgreSQL 契约测试的唯一 home（框架层）。
const PG_HOME_PREFIX = "packages/zephyr/zephyr-rdb/";

// 测试文件里出现即「在测 PG」的写法：门控变量、真库夹具、按方言建连接 / 渲染 / 包替身。
const PG_MARKERS: readonly RegExp[] = [
  /TEST_PG_URL/u,
  /createPostgresTestDatabase/u,
  /dialect\s*[:=]\s*["']postgres["']/u,
  /wrapDatabase\(\s*["']postgres["']/u,
];

// 遍历时跳过的目录：产物与依赖不是源文件。
const SKIP_DIRS: ReadonlySet<string> = new Set([
  "node_modules",
  "dist",
  "target",
  ".agents",
  ".git",
]);

/** 一处「业务层的测试在测 PG」。 */
export interface PgTestViolation {
  /** 仓库相对路径（`/` 分隔）。 */
  readonly file: string;
  /** 1-based 行号；文件名违规（`.pg.spec.`）时省略。 */
  readonly line?: number;
  /** 命中了什么（文件名或源码那一行）。 */
  readonly what: string;
  /** 该怎么改。 */
  readonly advice: string;
}

const ADVICE =
  "删掉 PG 断言：业务行为在 SQLite 上一套就够（两方言同一份 SQL），方言契约归 `packages/zephyr/zephyr-rdb` 的 PG 用例";

function isTestFile(name: string): boolean {
  return /\.spec(\.[a-z0-9]+)*\.tsx?$/u.test(name);
}

async function collect(dir: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      await collect(full, out);
    } else if (isTestFile(entry.name)) {
      out.push(full);
    }
  }
}

/**
 * 判一个测试文件：不在 `zephyr-rdb` 下就既不许叫 `.pg.spec.`，也不许出现 PG 门控 / 连接。
 * @param input - 仓库相对路径与源码全文。
 * @returns 违规行（空 = 绿）。
 */
export function pgTestViolationsOf(input: {
  readonly file: string;
  readonly source: string;
}): PgTestViolation[] {
  if (input.file.startsWith(PG_HOME_PREFIX)) return [];
  const violations: PgTestViolation[] = [];
  if ((input.file.split("/").at(-1) ?? "").includes(".pg.spec.")) {
    violations.push({ file: input.file, what: "PG 专属测试文件（`.pg.spec.`）", advice: ADVICE });
  }
  const lines = input.source.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!PG_MARKERS.some((marker) => marker.test(line))) continue;
    violations.push({ file: input.file, line: index + 1, what: line.trim(), advice: ADVICE });
  }
  return violations;
}

/**
 * 扫一遍 `packages/**` 的测试文件。
 * @param root - 仓库根。
 * @returns 判了多少个测试文件、以及违规的那些。
 */
export async function scanPgTests(root: string): Promise<{
  readonly files: number;
  readonly violations: readonly PgTestViolation[];
}> {
  const paths: string[] = [];
  await collect(join(root, "packages"), paths);
  const violations: PgTestViolation[] = [];
  for (const path of paths.sort()) {
    const file = relative(root, path).split("\\").join("/");
    const source = await readFile(path, "utf8");
    violations.push(...pgTestViolationsOf({ file, source }));
  }
  return { files: paths.length, violations };
}
