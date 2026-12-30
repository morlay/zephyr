// **`zephyr-app` 上游包白名单**：框架层的运行时包只认识**基础设施**与 **UI 原语**，表外的 `@deepseek-ai/*` 即业务泄漏。
//
// 为什么是工具：`packages/zephyr/zephyr-app/.agents/standards/BOUNDARIES.md` 写着「表外的包即业务泄漏，按所属的域
// 搬回」，但条文只在文档里就守不住——框架层一旦认识某个域的上游包，它的装配面就只装得下那一个域。
// 白名单表住 `rules.ts` 的 `ZEPHYR_APP_UPSTREAM_WHITELIST`（表是唯一 home），这里只做扫描与报告。
//
// **范围**：`packages/zephyr/zephyr-app/src/**` 的源码（`.ts` / `.tsx` / `.mts`，剪产物目录）。
// `__tests__` / `__examples__` 与 `src/testing` **都算**：判据问的是「本层认识哪些上游包」，非生产目录与 `./testing` 那个发布面
// 同样是本包的依赖面（`devDependencies` 也是本包发出去的清单）；面边界那类「测试装整应用是正当的」豁免说的是
// 「文件之间怎么引」，不是「认识谁」。
//
// **判的是出现**：`import` / `export … from` / `import()` 的说明符，以及源码里的字符串字面量（按名字点上游的
// 写法在 AST 里没有 import）。注释里的名字不算——注释不是依赖。子路径（`/src/*`、`/client`）归到包名上。
//
// **生成物豁免**（既有口径，见 `rules.ts` 的 `isGeneratedArtifact`）：首行 `// @generated` 的文件写的是上游
// 声明的如实投影，它从上游直连哪个包不是本层「认识域」的选择；手写物照旧一条不漏。
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "oxc-parser";
import { astNodeOf, propertyOf, stringOf } from "../shape.ts";
import {
  isGeneratedArtifact,
  isUpstreamSpecifier,
  isZephyrAppUpstreamAllowed,
  packageNameOf,
} from "./rules.ts";

/** AST 节点（ESTree 形态，字段取法与 `sql-escapes.ts` 同）。 */
interface AstNode {
  readonly type: string;
  readonly start?: number;
  readonly [key: string]: unknown;
}

/** 判据：值是不是 AST 节点。 */
function isNodeLike(value: unknown): value is AstNode {
  return (
    typeof value === "object" && value !== null && typeof Reflect.get(value, "type") === "string"
  );
}

/** 判据范围的源码根（仓库相对、`/` 分隔）。 */
export const ZEPHYR_APP_SOURCE_ROOT = "packages/zephyr/zephyr-app/src";

/** 不进扫描的目录名（产物与依赖）。 */
const SKIP_DIRS: ReadonlySet<string> = new Set(["node_modules", "dist", "lib", "target", ".tmp"]);

/** 源码后缀（`.css` 不在判据里：样式里点上游包的地方是注释，不是依赖）。 */
const SOURCE = /\.(?:ts|tsx|mts)$/u;

/** 字符串里点到的上游包名（`@deepseek-ai/<包>`：子路径不进名字）。 */
const UPSTREAM_NAME = /@deepseek-ai\/[A-Za-z0-9][A-Za-z0-9._-]*/gu;

/** 说明符与再导出：说明符在这些声明的 `source` 上。 */
const SPECIFIER_DECLARATIONS: ReadonlySet<string> = new Set([
  "ImportDeclaration",
  "ExportNamedDeclaration",
  "ExportAllDeclaration",
  "ImportExpression",
]);

/** 这处引用是怎么写出来的。 */
export type UpstreamReferenceKind = "import" | "string";

/** 一处上游引用。 */
export interface UpstreamReference {
  /** 仓库相对路径（`/` 分隔）。 */
  readonly file: string;
  /** 1 起的行号。 */
  readonly line: number;
  /** 上游包名（`@deepseek-ai/<包>`，子路径已归到包上）。 */
  readonly name: string;
  /** 出现原文（说明符或字符串值）。 */
  readonly specifier: string;
  /** import 类还是字符串引用。 */
  readonly kind: UpstreamReferenceKind;
}

/** 一处表外引用（红）。 */
export interface ZephyrAppUpstreamViolation extends UpstreamReference {
  /** 怎么改（报告里逐处带上）。 */
  readonly advice: string;
}

/** 一次扫描的结果。 */
export interface ZephyrAppUpstreamScan {
  /** 判了多少份源码（扫空 = 绿是假绿）。 */
  readonly files: number;
  /** 其中几份是生成物（按既有口径豁免）。 */
  readonly generated: number;
  /** 全部上游引用（含表内的：报告与排错都读它）。 */
  readonly references: readonly UpstreamReference[];
  /** 表外的引用（红）。 */
  readonly violations: readonly ZephyrAppUpstreamViolation[];
}

/** 违规文案的正面部分：怎么改。 */
const ADVICE =
  "表外的上游包即业务泄漏：那一行搬回它所属的域（框架层不认识域）。" +
  "确实是基础设施或 UI 原语，就把包名加进 `rules.ts` 的 `ZEPHYR_APP_UPSTREAM_WHITELIST`，并写下它凭什么在本包；" +
  "边界原文见 `packages/zephyr/zephyr-app/.agents/standards/BOUNDARIES.md`。";

/**
 * 这个路径该不该判：在范围的源码根下、是源码、不是产物。
 * @param path 仓库相对路径（`/` 分隔）。
 */
export function isZephyrAppUpstreamCheckedPath(path: string): boolean {
  if (!SOURCE.test(path)) return false;
  if (!path.startsWith(ZEPHYR_APP_SOURCE_ROOT + "/")) return false;
  return !path.split("/").some((part) => SKIP_DIRS.has(part));
}

/**
 * 某个偏移所在的行号（1-based）。
 * @param text 文件全文。
 * @param offset 节点起点。
 */
function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset && index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

/**
 * 模板字符串的静态文本（`` ` ` `` 里每一段的 cooked 值；插值部分不算）。
 * @param node TemplateLiteral 节点。
 */
function quasiTextsOf(node: AstNode): string[] {
  const quasis = propertyOf(node, "quasis");
  if (!Array.isArray(quasis)) return [];
  const out: string[] = [];
  for (const quasi of quasis) {
    const value = stringOf(propertyOf(quasi, "value"), "cooked");
    if (value !== undefined) out.push(value);
  }
  return out;
}

/**
 * 一个文件里的上游引用（判据本体）。
 *
 * 两类都收：说明符（`import` / `export … from` / `import()`）与字符串字面量。`import type` 也算——
 * 类型边同样建立「认识谁」。
 * @param file 仓库相对路径。
 * @param text 文件全文。
 * @param program oxc 的 program 节点。
 * @returns 引用（按出现顺序；含表内的，表内表外由扫描侧分）。
 */
export function upstreamReferencesOf(
  file: string,
  text: string,
  program: AstNode,
): UpstreamReference[] {
  const out: UpstreamReference[] = [];
  const push = (
    name: string,
    specifier: string,
    kind: UpstreamReferenceKind,
    offset: number,
  ): void => {
    out.push({ file, line: lineAt(text, offset), name, specifier, kind });
  };
  const pushNames = (haystack: string, offset: number): void => {
    for (const match of haystack.matchAll(UPSTREAM_NAME)) {
      push(match[0], haystack, "string", offset + (match.index ?? 0));
    }
  };
  const startOf = (node: unknown): number => {
    const start = propertyOf(node, "start");
    return typeof start === "number" ? start : 0;
  };
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (!isNodeLike(node)) return;
    const typed = node;
    if (SPECIFIER_DECLARATIONS.has(typed.type)) {
      const source = propertyOf(typed, "source");
      const spec = stringOf(source, "value");
      if (spec !== undefined) {
        if (isUpstreamSpecifier(spec)) {
          push(packageNameOf(spec), spec, "import", startOf(source ?? typed));
        }
        return;
      }
      // 说明符不是字符串字面量（`import(变量)`、`` import(`…`) ``），或这个声明压根没有 `source`
      // （`export const x = "…"`）：接着往下走，实参 / 初始化里的字面量照「字符串引用」那条判。
    }
    if (typed.type === "Literal") {
      const value = stringOf(typed, "value");
      if (value !== undefined) pushNames(value, startOf(typed));
      return;
    }
    if (typed.type === "TemplateLiteral") {
      const start = startOf(typed);
      for (const quasi of quasiTextsOf(typed)) pushNames(quasi, start);
      return;
    }
    for (const [key, value] of Object.entries(typed)) {
      if (key === "type" || key === "parent" || key === "start" || key === "end") continue;
      visit(value);
    }
  };
  visit(program);
  return out.sort((left, right) => left.line - right.line);
}

/**
 * 一个文件里的上游引用（解析入口）。
 * @param file 仓库相对路径。
 * @param text 文件全文。
 */
export async function upstreamReferencesOfFile(
  file: string,
  text: string,
): Promise<UpstreamReference[]> {
  const program = astNodeOf((await parse(file, text)).program, `解析 ${file}`);
  return upstreamReferencesOf(file, text, program);
}

/**
 * 递归列判据范围内的源码（相对仓库根、`/` 分隔、排好序）。
 * @param root 仓库根（绝对路径）。
 */
export async function zephyrAppSourceFilesOf(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const next = prefix + "/" + entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(join(dir, entry.name), next);
        continue;
      }
      if (isZephyrAppUpstreamCheckedPath(next)) out.push(next);
    }
  };
  const dir = join(root, ZEPHYR_APP_SOURCE_ROOT);
  const isDir = await stat(dir).then(
    (info) => info.isDirectory(),
    () => false,
  );
  if (!isDir) return [];
  await walk(dir, ZEPHYR_APP_SOURCE_ROOT);
  return out.sort();
}

/**
 * 扫一个仓库的 `zephyr-app` 源码：表外的上游引用即违规。
 * @param root 仓库根的绝对路径。
 * @returns 份数、全部引用与表外的违规。
 */
export async function scanZephyrAppUpstreams(root: string): Promise<ZephyrAppUpstreamScan> {
  const files = await zephyrAppSourceFilesOf(root);
  const references: UpstreamReference[] = [];
  const violations: ZephyrAppUpstreamViolation[] = [];
  let generated = 0;
  for (const file of files) {
    const text = await readFile(join(root, file), "utf8");
    // 生成物豁免按既有口径：认首行头注，按文件判（不按包判）。
    if (isGeneratedArtifact(text)) {
      generated += 1;
      continue;
    }
    for (const reference of await upstreamReferencesOfFile(file, text)) {
      references.push(reference);
      if (isZephyrAppUpstreamAllowed(reference.name)) continue;
      violations.push({ ...reference, advice: ADVICE });
    }
  }
  return { files: files.length, generated, references, violations };
}
