// **注释里引用的仓内文档**：注释写的文档必须还在；`.scratch`（临时产物）不进仓库，注释引用它也是死引用。
//
// 为什么是工具：文档判据只看 md 自己的链接，代码注释里的引用没有第二条检查——记录删了、改了名，
// 注释里的路径就成了空指针，读注释的人按它找过去只会找空。
//
// 范围：仓库源码 `.ts` / `.tsx` / `.mjs` / `.js` 里**真正的注释**（AST 的 `comments`，字符串里的不算）。
// 排除：`vendor/deepseek-harness/**`（上游只读）、`node_modules` / `dist` / `target` / `.tmp` 这些产物与临时目录、
// 首行 `@generated` 的生成物。
//
// 两条判据：
//   ① comment-dead-ref     注释里的文档引用必须存在：带 `/` 的路径按「文件所在目录逐级向上、直到仓库根」解析
//                          （`.agents/…` 相对包根、`../` 相对文件、`packages/…` 相对仓库根都对）；
//                          裸 `<name>.md` 只在它长得像本仓文档名（记录 `YYYYMMDD-*.md`、全大写规范 / 入口 `*.md`）
//                          时才算引用——`foo.md` 这种示例不算
//   ② comment-scratch-ref  注释不得引用 `.scratch` 目录下的东西：临时产物不进仓库，写了就是死引用
//
// 示例 / 占位的写法：文档名写成 `<name>.md`（尖括号不在路径字符里），自然不算引用，不需要白名单。
import { readdir, readFile, stat } from "node:fs/promises";
import { join, posix } from "node:path";
import { parse } from "oxc-parser";
import type { DocViolation } from "./docs-links.ts";

/** 扫描范围的扩展名（`*.d.ts` 也在内：它一样带注释）。 */
const SOURCE_FILE = /\.(?:ts|tsx|mjs|js)$/u;

/** 不进判据的目录：产物、临时目录（`.tmp` 测试产物、`.scratch` 人工票据）与 git。 */
const SKIP_DIRS: ReadonlySet<string> = new Set([
  "node_modules",
  "dist",
  "target",
  ".git",
  ".tmp",
  ".scratch",
]);

/** 上游只读副本：它不归本仓改，注释里的引用不归这条判据。 */
const UPSTREAM_PREFIX = "vendor/deepseek-harness/";

/** 生成物的首行头注（`// @generated …` / `/* @generated …`）。 */
const GENERATED_SOURCE = /^\s*(?:\/\/|\/\*)\s*@generated\b/u;

/** 注释里的文档引用 token：占位写法（`<name>.md`）因尖括号不在字符类里而不匹配。 */
const MD_TOKEN = /[A-Za-z0-9_\-./\u4e00-\u9fff]+\.md(?![A-Za-z0-9_\u4e00-\u9fff])/gu;

/** 注释里引用的 `.scratch` 下的路径。 */
const SCRATCH_TOKEN = /(?:[A-Za-z0-9_\-.]+\/)*\.scratch\/[^\s`'"，。；、)）\]】]*/u;

/** 形如仓库文档名的裸文件名：记录 `YYYYMMDD-*.md`，或全大写规范 / 入口 `*.md`。 */
const RECORD_NAME = /^\d{8}-.+\.md$/u;
const CAPITAL_NAME = /^[A-Z][A-Z0-9_]+\.md$/u;

/**
 * 这份路径在不在扫描范围里（相对路径、`/` 分隔）。
 * @param path 相对仓库根的路径。
 * @returns 在范围里则为 true。
 */
function inScope(path: string): boolean {
  if (path.startsWith(UPSTREAM_PREFIX)) return false;
  return !path.split("/").some((part) => SKIP_DIRS.has(part));
}

/**
 * 递归列出要扫的源码文件（相对 root、`/` 分隔、排好序）。
 * @param root 仓库根。
 * @returns 相对路径列表。
 */
async function sourceFilesOf(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const next = prefix === "" ? entry.name : prefix + "/" + entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(join(dir, entry.name), next);
      } else if (SOURCE_FILE.test(entry.name) && inScope(next)) out.push(next);
    }
  };
  await walk(root, "");
  return out.sort();
}

/**
 * 仓内全部 md 的 basename 集合（判裸 `<name>.md` 用：仓内有同名 md 才算引用）。
 * @param root 仓库根。
 * @returns md 文件名集合。
 */
async function docNamesOf(root: string): Promise<Set<string>> {
  const names = new Set<string>();
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const next = prefix === "" ? entry.name : prefix + "/" + entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(join(dir, entry.name), next);
      } else if (entry.name.endsWith(".md") && inScope(next)) names.add(entry.name);
    }
  };
  await walk(root, "");
  return names;
}

/** 一份源码的判据输入。 */
export interface CommentRefInput {
  /** 相对仓库根的路径（`/` 分隔）。 */
  readonly file: string;
  readonly text: string;
  /** 仓内全部 md 的 basename（裸 `<name>.md` 的判据用它）。 */
  readonly docNames: ReadonlySet<string>;
  /** 仓库相对路径 → 是不是一份存在的文件（真实 fs；用例造临时目录）。 */
  readonly isFile: (relative: string) => Promise<boolean>;
}

/**
 * 把一段注释里的一条文档 token 解析成仓库相对路径的候选（先文件所在目录，再逐级向上到仓库根）。
 * @param file 源码文件（相对仓库根）。
 * @param token 注释里的 token。
 * @returns 规范化的候选路径（已去掉越出仓库根的）。
 */
export function candidatesOf(file: string, token: string): string[] {
  const clean = token.startsWith("/") ? token.slice(1) : token;
  if (token.startsWith("/")) return [posix.normalize(clean)];
  const parts = file.split("/");
  parts.pop();
  const out: string[] = [];
  for (let i = parts.length; i >= 0; i--) {
    const base = parts.slice(0, i).join("/");
    const candidate = posix.normalize(base === "" ? clean : base + "/" + clean);
    if (candidate.startsWith("../") || candidate === "..") continue;
    out.push(candidate);
  }
  return out;
}

/**
 * 一行文本是哪个 1-based 行。
 * @param starts 每行起始偏移。
 * @param offset 字符偏移。
 * @returns 1-based 行号。
 */
function lineOf(starts: readonly number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((starts[mid] ?? 0) <= offset) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

/**
 * 判一份源码的注释。
 * @param input 源码与解析所需的上下文。
 * @returns 违规列表（空 = 绿）。
 */
export async function checkCommentRefs(input: CommentRefInput): Promise<DocViolation[]> {
  const { file, text, docNames, isFile } = input;
  const out: DocViolation[] = [];
  const sourceLines = text.split(/\r?\n/u);
  const starts: number[] = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  const parsed = await parse(file, text);
  for (const comment of parsed.comments) {
    const base = lineOf(starts, comment.start);
    const valueLines = comment.value.split(/\r?\n/u);
    for (let i = 0; i < valueLines.length; i++) {
      const raw = valueLines[i] ?? "";
      const line = base + i;
      const sourceLine = (sourceLines[line - 1] ?? "").trim();
      const masked = raw.replace(/https?:\/\/\S+/gu, (span) => " ".repeat(span.length));
      const scratch = SCRATCH_TOKEN.exec(masked);
      if (scratch !== null) {
        out.push({
          rule: "comment-scratch-ref",
          file,
          line,
          text: sourceLine,
          why:
            "注释引用了 `" +
            scratch[0] +
            "`：`.scratch/` 是临时产物、不进仓库，注释里写它就是死引用（要留的事实落成记录）",
        });
      }
      for (const match of masked.matchAll(MD_TOKEN)) {
        const token = match[0];
        if (token.includes("/")) {
          const candidates = candidatesOf(file, token);
          let found = false;
          for (const candidate of candidates) {
            if (await isFile(candidate)) {
              found = true;
              break;
            }
          }
          if (found) continue;
          out.push({
            rule: "comment-dead-ref",
            file,
            line,
            text: sourceLine,
            why:
              "注释引用的 `" +
              token +
              "` 不存在（按文件目录逐级向上到仓库根都没找到）：改成真在的那份路径，或删掉这条引用",
          });
          continue;
        }
        if (docNames.has(token)) continue;
        if (!RECORD_NAME.test(token) && !CAPITAL_NAME.test(token)) continue;
        out.push({
          rule: "comment-dead-ref",
          file,
          line,
          text: sourceLine,
          why:
            "注释引用的 `" +
            token +
            "` 在仓里没有同名 md：改成真在的那份（写全路径或相对路径），或删掉这条引用",
        });
      }
    }
  }
  return out;
}

/** 全仓注释引用判据的结果。 */
export interface CommentRefScan {
  /** 判了多少份源码（报告里要说出来：扫空 = 绿是假绿）。 */
  readonly files: number;
  readonly violations: readonly DocViolation[];
}

/**
 * 扫一个仓库的全部源码注释。
 * @param root 仓库根的绝对路径。
 * @returns 份数与违规。
 */
export async function scanCommentRefs(root: string): Promise<CommentRefScan> {
  const docNames = await docNamesOf(root);
  const candidates = await sourceFilesOf(root);
  const isFile = async (relative: string): Promise<boolean> =>
    await stat(join(root, relative)).then(
      (info) => info.isFile(),
      () => false,
    );
  const violations: DocViolation[] = [];
  let files = 0;
  for (const file of candidates) {
    const text = await readFile(join(root, file), "utf8");
    if (GENERATED_SOURCE.test(text)) continue;
    files += 1;
    violations.push(...(await checkCommentRefs({ file, text, docNames, isFile })));
  }
  return { files, violations };
}
