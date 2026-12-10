// 业务包不写 SQL：DDL、方言相关片段、原生查询都从表定义与表句柄算出来。
//
// **为什么是工具**：`zephyr-rdb/README.md` 写着「`raw(sql, params)` 是唯一逃生口，业务包里不该出现它」，
// 但那条只写在 README 里 —— 于是 `packages/agent-ex/session-rdb` 攒到 20 多处 `fragment(...)` 手拼 DDL 与
// `ALTER TABLE`，而 SQLite 与 PostgreSQL 的差异全靠人记。真机上已经因此出过一次：软删列在 PG 分支写成
// `integer`（32 位）而表定义是 `bigint`，本地 SQLite 看不出来。
//
// **判据范围**：上层三包（`packages/agent` / `packages/agent-ex` / `packages/dsh-bundle`）的生产代码。
// 框架层 `packages/zephyr/**` 正是「把定义渲染成 SQL」的地方，不在范围里。
//
// **判的是调用**：`fragment(...)` 与 `raw(...)`（含 `import { fragment as sql }` 之后的别名调用）。
// 一行 import 没有调用时没有产出任何 SQL，不报。
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "oxc-parser";
import { astNodeOf, propertyOf, stringOf } from "../shape.ts";

/** AST 节点（ESTree 形态，字段取法与 `package-audit.ts` 同）。 */
interface AstNode {
  readonly type: string;
  readonly start?: number;
  readonly [key: string]: unknown;
}

/** 判据：值是不是 AST 节点。 */
function isNodeLike(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && typeof Reflect.get(value, "type") === "string";
}

/** 取一串 AST 节点。 */
function nodesOf(value: unknown): readonly AstNode[] {
  return Array.isArray(value) ? value.filter(isNodeLike) : [];
}

/** 节点的起始偏移（没有就给 0）。 */
function startOf(node: AstNode): number {
  const start = Reflect.get(node, "start");
  return typeof start === "number" ? start : 0;
}

/** 一处手写 SQL 的出口。 */
export interface SqlEscapeHit {
  /** 1-based 行号。 */
  readonly line: number;
  /** 命中的写法（`fragment()` / `raw()`）。 */
  readonly what: string;
}

/** `zephyr-rdb` 的两个逃生口：手写 SQL 片段与原生查询。 */
const SQL_ESCAPES: ReadonlySet<string> = new Set(["fragment", "raw"]);

/**
 * 基线：路径 → 这个文件**当前有几处**。**这是待搬的账，不是豁免**。
 *
 * 逐条都是「手拼 DDL / 原生 SQL 的迁移工具，本该在 `zephyr-rdb`」。多一处即红（新写的 SQL 进不来），
 * 少一处也红（搬走过就把数降下来）——「只降不升」靠这一条机械判，不靠人记。归零的条目直接删掉。
 * 加/改之前先答一句：这段 SQL 能不能由表定义、表句柄或 `zephyr-rdb` 的 schema 变更算出来？能就别加。
 */
export const SQL_ESCAPE_ALLOW: ReadonlyMap<string, number> = new Map([
  ["packages/agent-ex/session-rdb/src/data/backend-rdb.ts", 2],
  ["packages/agent-ex/session-rdb/src/data/entities/v3/storage-records.ts", 1],
  ["packages/agent-ex/session-rdb/src/data/store/attachment-refs-by-event.ts", 1],
  ["packages/agent-ex/session-rdb/src/data/store/attachments.ts", 1],
  ["packages/agent-ex/session-rdb/src/data/store/drop-foreign-keys.ts", 1],
  ["packages/agent-ex/session-rdb/src/data/store/legacy-tables.ts", 2],
  ["packages/agent-ex/session-rdb/src/data/store/parent-session-not-null.ts", 4],
  ["packages/agent-ex/session-rdb/src/data/store/redundant-indexes.ts", 1],
  ["packages/agent-ex/session-rdb/src/data/store/rewind-schema.ts", 6],
  ["packages/agent-ex/session-rdb/src/data/store/session-turns.ts", 1],
  ["packages/agent-ex/session-rdb/src/data/store/table-rebuild.ts", 6],
]);

/** 判据范围的目录前缀（与 `deploy-values.ts` 的上层三包一致）。 */
export const SQL_ESCAPE_SCOPES: readonly string[] = [
  "packages/agent/",
  "packages/agent-ex/",
  "packages/dsh-bundle/",
];

/** 不进扫描的目录名（产物）。 */
const SKIP_DIRS: ReadonlySet<string> = new Set(["node_modules", "dist", "lib", "target", ".tmp"]);

/** 源码后缀。 */
const SOURCE = /\.(?:ts|tsx|mts)$/u;

/** 测试路径：用例里拼 SQL 造库是正当的，不算业务代码写 SQL。 */
export function isSqlEscapeTestPath(path: string): boolean {
  return path.split("/").includes("__tests__") || /\.spec\.[^./]+$/u.test(path);
}

/**
 * 这条判据该不该看这个文件：范围之内、是源码、不是产物、不是测试。
 * @param path - 仓库相对路径（`/` 分隔）。
 */
export function isSqlEscapeCheckedPath(path: string): boolean {
  if (!SOURCE.test(path)) return false;
  if (!SQL_ESCAPE_SCOPES.some((scope) => path.startsWith(scope))) return false;
  if (path.split("/").some((part) => SKIP_DIRS.has(part))) return false;
  return !isSqlEscapeTestPath(path);
}

/** 违规文案的正面部分：怎么改。 */
const ADVICE =
  "业务包不写 SQL：DDL 与方言差异由 `zephyr-rdb` 从 `defineTable` 的定义算（表结构变更走 `planSchema` 的 change）；" +
  "数据迁移用表句柄与 `E.*`。确实绕不过时，把文件与**处数**加进 `sql-escapes.ts` 的 `SQL_ESCAPE_ALLOW` 并写清为什么。";

/**
 * 某个偏移所在的行号（1-based）。
 * @param text - 文件全文。
 * @param offset - 节点起点。
 */
function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset && index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

/** 节点上的名字（标识符的 `name` 或字面量的 `value`）。 */
function nameOfNode(node: unknown): string | undefined {
  return stringOf(node, "name") ?? stringOf(node, "value");
}

/**
 * AST 里认出来的手写 SQL 出口。
 * @param text - 文件全文（算行号用）。
 * @param program - oxc 的 program 节点。
 * @returns 命中（行号 + 写法）。
 */
export function sqlEscapesOf(text: string, program: AstNode): SqlEscapeHit[] {
  const out: SqlEscapeHit[] = [];
  /** 本地名 → 原名：`import { fragment as sql }` 之后，`sql()` 也是同一个出口。 */
  const aliases = new Map<string, string>();
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (!isNodeLike(node)) return;
    const typed = node;
    if (propertyOf(typed, "type") === "ImportDeclaration") {
      for (const specifier of nodesOf(propertyOf(typed, "specifiers"))) {
        const imported = nameOfNode(specifier["imported"]);
        const local = nameOfNode(specifier["local"]);
        if (imported === undefined || local === undefined || !SQL_ESCAPES.has(imported)) continue;
        aliases.set(local, imported);
      }
    }
    if (propertyOf(typed, "type") === "CallExpression") {
      const local = nameOfNode(propertyOf(typed, "callee"));
      const resolved = local === undefined ? undefined : (aliases.get(local) ?? local);
      if (resolved !== undefined && SQL_ESCAPES.has(resolved)) {
        out.push({ line: lineAt(text, startOf(typed)), what: resolved + "()" });
      }
    }
    for (const [key, value] of Object.entries(typed)) {
      if (key === "type" || key === "parent" || key === "start" || key === "end") continue;
      visit(value);
    }
  };
  visit(program);
  return out;
}

/**
 * 判一个文件里的全部出口（不做白名单裁剪：基线核对要拿总数）。
 * @param path - 仓库相对路径。
 * @param text - 全文。
 * @returns 命中（按行号升序）。
 */
export async function sqlEscapesOfFile(path: string, text: string): Promise<SqlEscapeHit[]> {
  const program = astNodeOf((await parse(path, text)).program, `解析 ${path}`);
  return sqlEscapesOf(text, program).sort((left, right) => left.line - right.line);
}

/** 一次全仓扫描的结果。 */
export interface SqlEscapeScan {
  /** 判了多少个文件（扫空 = 绿是假绿）。 */
  readonly files: number;
  readonly violations: readonly { readonly file: string; readonly line: number; readonly what: string; readonly why: string }[];
  /** 基线没跟上的条目（搬走过就降下来，删光了就删掉这一项）。 */
  readonly staleBaselines: readonly string[];
}

/**
 * 递归列要判的文件（相对仓库根、`/` 分隔、排好序）。
 * @param root - 仓库根（绝对路径）。
 */
export async function sqlEscapeFilesOf(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const next = prefix === "" ? entry.name : prefix + "/" + entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(join(dir, entry.name), next);
      } else if (isSqlEscapeCheckedPath(next)) out.push(next);
    }
  };
  for (const scope of SQL_ESCAPE_SCOPES) {
    const relativeScope = scope.replace(/\/$/u, "");
    const dir = join(root, relativeScope);
    if (!(await stat(dir).then((info) => info.isDirectory(), () => false))) continue;
    await walk(dir, relativeScope);
  }
  return out.sort();
}

/**
 * 扫一个仓库。
 * @param root - 仓库根的绝对路径。
 * @returns 份数、违规与没跟上的基线。
 */
export async function scanSqlEscapes(root: string): Promise<SqlEscapeScan> {
  const files = await sqlEscapeFilesOf(root);
  const violations: { file: string; line: number; what: string; why: string }[] = [];
  const staleBaselines: string[] = [];
  for (const file of files) {
    const hits = await sqlEscapesOfFile(file, await readFile(join(root, file), "utf8"));
    const baseline = SQL_ESCAPE_ALLOW.get(file);
    const max = baseline ?? 0;
    if (hits.length > max) {
      for (const hit of hits.slice(max)) {
        violations.push({ file, line: hit.line, what: hit.what, why: ADVICE });
      }
      continue;
    }
    if (hits.length < max) {
      staleBaselines.push(
        file + "  基线是 " + String(max) + " 处、实际 " + String(hits.length) + " 处：把 max 降到 " + String(hits.length) + "（或删掉这一项）",
      );
    }
  }
  // 白名单里指向不存在文件的条目同样算没跟上（文件改名 / 删掉了）。
  const seen = new Set(files);
  for (const path of SQL_ESCAPE_ALLOW.keys()) {
    if (!seen.has(path)) staleBaselines.push(path + "  基线指向的文件不在扫描范围里：删掉它");
  }
  return { files: files.length, violations, staleBaselines };
}
