// `import.meta.glob` 的 rolldown 插件（示例聚合用）。
//
// vite（dev 链）与 vitest 原生支持 `import.meta.glob`；**rolldown 1.6 不处理它**（原样输出，浏览器里
// `import.meta.glob is not a function`）。所以两条 rolldown 链（联邦现场打包 / 预编译，与 devkit 单包
// 构建）各挂这一份插件——两份**逐字同形**（除 import 路径），class 名与产物形态才会一致。
//
// 语义对齐 vite（只做示例聚合需要的那一面，不做其它选项）：
//   · pattern 是字符串或字符串数组；相对路径按**当前文件**解析（`./x/*.tsx`、`../x/*.tsx`），
//     `/` 开头按项目根解析（需要 `root`）；
//   · 键是 pattern 相对当前文件的路径（vite 的键形态；`/` 开头的是相对 root 的 `/…`）；
//   · `{ eager: true }` 展开成静态 import 的映射（值是模块命名空间 `import * as`）；
//     不带 eager 时展开成 `() => import(...)` 的懒加载映射。
//   · 其它选项（`import` / `query` / …）不支持：遇到直接抛错，不静默按错的口径展开。
import { readdir } from "node:fs/promises";
import { dirname, join, relative, resolve as resolvePath } from "node:path";
import type { Plugin } from "rolldown";

/** 插件选项。 */
export interface ImportMetaGlobPluginOptions {
  /** 项目根：`/` 开头的 pattern 按它解析（不传时遇到绝对 pattern 抛错）。 */
  root?: string;
}

/** 一个调用解析出来的参数。 */
interface GlobCall {
  readonly patterns: readonly string[];
  readonly eager: boolean;
}

/** 字符串字面量（`'` / `"` / 无插值的模板串）的求值结果。 */
function readString(text: string, start: number): { readonly value: string; readonly end: number } {
  const quote = text[start] ?? "";
  let index = start + 1;
  let value = "";
  while (index < text.length) {
    const ch = text[index] ?? "";
    if (ch === "\\") {
      const next = text[index + 1] ?? "";
      value +=
        next === "n" ? "\n" : next === "t" ? "\t" : next === "r" ? "\r" : next === "" ? "" : next;
      index += 2;
      continue;
    }
    if (ch === quote) return { value, end: index + 1 };
    value += ch;
    index += 1;
  }
  throw new Error("import.meta.glob 的字符串字面量没有收尾");
}

/** 跳过空白与注释。 */
function skipTrivia(text: string, start: number): number {
  let index = start;
  while (index < text.length) {
    const ch = text[index] ?? "";
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      index += 1;
      continue;
    }
    if (ch === "/" && text[index + 1] === "/") {
      const nl = text.indexOf("\n", index);
      index = nl < 0 ? text.length : nl + 1;
      continue;
    }
    if (ch === "/" && text[index + 1] === "*") {
      const close = text.indexOf("*/", index + 2);
      index = close < 0 ? text.length : close + 2;
      continue;
    }
    break;
  }
  return index;
}

/** `import.meta.glob` 的关键字文本（只在代码区识别调用，字符串 / 注释 / 正则里的同形文本是数据）。 */
const GLOB_CALL = "import.meta.glob";

/** 读一个字符串 / 模板串字面量并返回其结束后的下标；读不成（例如 JSX 文本里的撇号）返回 undefined。 */
function tryReadString(text: string, start: number): number | undefined {
  const quote = text[start] ?? "";
  let index = start + 1;
  while (index < text.length) {
    const ch = text[index] ?? "";
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === quote) return index + 1;
    index += 1;
  }
  return undefined;
}

/** 这里的一个 `/` 是不是正则字面量的开始（看它前面最近的非空白字符能不能结束一个表达式）。 */
function regexCanStartAfter(text: string, start: number): boolean {
  let before = start - 1;
  while (before >= 0 && /\s/u.test(text[before] ?? "")) before -= 1;
  if (before < 0) return true;
  return "([{,;=:!&|?+-*%^~<>".includes(text[before] ?? "");
}

/** 从 `/` 读一个正则字面量（含 flags）并返回结束下标；读不成（跨行没闭合）返回 undefined。 */
function readRegExp(text: string, start: number): number | undefined {
  let index = start + 1;
  let inClass = false;
  while (index < text.length) {
    const ch = text[index] ?? "";
    if (ch === "\n") return undefined;
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (ch === "/" && !inClass) {
      index += 1;
      while (index < text.length && /[a-z]/iu.test(text[index] ?? "")) index += 1;
      return index;
    }
    index += 1;
  }
  return undefined;
}

/** 标识符字符（`import.meta.glob` 前紧邻这些时不是关键字本身：`fooimport.meta.glob` / `x.import.meta.glob`）。 */
function isIdentifierPart(ch: string): boolean {
  return ch !== "" && /[A-Za-z0-9_$.]/u.test(ch);
}

/** 从 `(` 的下一位读到配对的 `)`（跳过字符串与注释）。 */
function readCallArguments(
  text: string,
  openParen: number,
): { readonly args: string; readonly end: number } {
  let depth = 0;
  let index = openParen;
  while (index < text.length) {
    const ch = text[index] ?? "";
    if (ch === '"' || ch === "'" || ch === "`") {
      index = readString(text, index).end;
      continue;
    }
    if (ch === "/" && (text[index + 1] === "/" || text[index + 1] === "*")) {
      index = skipTrivia(text, index);
      continue;
    }
    if (ch === "(") depth += 1;
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) return { args: text.slice(openParen + 1, index), end: index + 1 };
    }
    index += 1;
  }
  throw new Error("import.meta.glob( 没有配对的 )");
}

/** 解析一个调用的参数：`pattern` 或 `[pattern, …]`，可选第二参对象（只认 `eager`）。 */
function parseCallArguments(args: string): GlobCall {
  const patterns: string[] = [];
  let eager = false;
  let index = skipTrivia(args, 0);
  if (args[index] === "[") {
    index += 1;
    for (;;) {
      index = skipTrivia(args, index);
      if (args[index] === "]") {
        index += 1;
        break;
      }
      const literal = readString(args, index);
      patterns.push(literal.value);
      index = skipTrivia(args, literal.end);
      if (args[index] === ",") index += 1;
    }
  } else {
    const literal = readString(args, index);
    patterns.push(literal.value);
    index = literal.end;
  }
  // 余下的参数：可有选项对象，可有尾随逗号（多行写法常见）。
  for (;;) {
    index = skipTrivia(args, index);
    if (index >= args.length) break;
    if (args[index] === ",") {
      index += 1;
      continue;
    }
    if (args[index] !== "{") throw new Error("import.meta.glob 的第二参只支持对象字面量");
    const close = args.indexOf("}", index);
    if (close < 0) throw new Error("import.meta.glob 的选项对象没有收尾");
    const body = args
      .slice(index + 1, close)
      .replace(/\/\*[\s\S]*?\*\//gu, "")
      .trim();
    for (const entry of body
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "")) {
      const [key, ...rest] = entry.split(":");
      const name = (key ?? "").trim();
      const value = rest.join(":").trim();
      if (name === "eager") {
        if (value !== "true" && value !== "false")
          throw new Error("import.meta.glob 的 eager 要是布尔字面量");
        eager = value === "true";
        continue;
      }
      if (name === "import") continue; // `import: '*'` 是默认值，显式写出也不改语义
      throw new Error(`import.meta.glob 不支持的选项：${name}（本仓只展开 eager / 懒加载）`);
    }
    index = close + 1;
  }
  if (patterns.length === 0) throw new Error("import.meta.glob 至少要一个 pattern");
  return { patterns, eager };
}

/** path 的 posix 形态（正斜杠）。 */
function toPosix(path: string): string {
  return path.replace(/\\/gu, "/");
}

/** 把 posix 形态的绝对路径 pattern 转成匹配用的正则。 */
function globToRegExp(pattern: string): RegExp {
  const escaped: string[] = [];
  let index = 0;
  const escape = (ch: string): string => ch.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  while (index < pattern.length) {
    const ch = pattern[index] ?? "";
    if (ch === "*") {
      if (pattern[index + 1] === "*") {
        if (pattern[index + 2] === "/") {
          escaped.push("(?:[^/]+/)*");
          index += 3;
          continue;
        }
        escaped.push(".*");
        index += 2;
        continue;
      }
      escaped.push("[^/]*");
      index += 1;
      continue;
    }
    if (ch === "?") {
      escaped.push("[^/]");
      index += 1;
      continue;
    }
    if (ch === "{") {
      const close = pattern.indexOf("}", index);
      if (close > index) {
        const alts = pattern
          .slice(index + 1, close)
          .split(",")
          .map((alt) => alt.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
        escaped.push(`(?:${alts.join("|")})`);
        index = close + 1;
        continue;
      }
    }
    escaped.push(escape(ch));
    index += 1;
  }
  return new RegExp(`^${escaped.join("")}$`, "u");
}

/** 递归列出目录下的全部文件（跳过 `node_modules` 与 dotfile 目录：示例聚合用不到）。 */
async function listFiles(dir: string, out: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out; // 目录不存在：空匹配（vite 也返回空对象）
  }
  for (const entry of entries) {
    const child = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      await listFiles(child, out);
    } else if (entry.isFile()) {
      out.push(child);
    }
  }
  return out;
}

/** 一个 pattern 匹配到的文件：`key`（映射键）与 `specifier`（import 用的相对路径）。 */
interface GlobMatch {
  readonly key: string;
  readonly specifier: string;
  readonly file: string;
}

/** 把一个 pattern 按「相对当前文件」或「相对 root」解析成匹配结果（按 key 排序）。 */
async function matchPattern(
  importer: string,
  pattern: string,
  root: string | undefined,
): Promise<readonly GlobMatch[]> {
  const importerDir = dirname(importer);
  const absolute = pattern.startsWith("/")
    ? root === undefined
      ? undefined
      : join(root, pattern.slice(1))
    : resolvePath(importerDir, pattern);
  if (absolute === undefined) {
    throw new Error("import.meta.glob 的绝对 pattern 需要插件选项 root：" + pattern);
  }
  const posixPattern = toPosix(absolute);
  const wildcard = posixPattern.search(/[*?{]/u);
  const base =
    wildcard < 0
      ? dirname(absolute)
      : posixPattern.slice(0, posixPattern.lastIndexOf("/", wildcard)) || "/";
  const regex = globToRegExp(posixPattern);
  const files =
    wildcard < 0 && (await listFiles(dirname(absolute))).includes(absolute)
      ? [absolute]
      : await listFiles(base);
  const matches: GlobMatch[] = [];
  for (const file of files) {
    if (!regex.test(toPosix(file))) continue;
    const fromImporter = toPosix(relative(importerDir, file));
    const specifier = fromImporter.startsWith(".") ? fromImporter : `./${fromImporter}`;
    const key = pattern.startsWith("/") ? `/${toPosix(relative(root ?? "/", file))}` : specifier;
    matches.push({ key, specifier, file });
  }
  return matches.sort((left, right) => left.key.localeCompare(right.key));
}

/**
 * `import.meta.glob` 插件（rolldown 用：联邦打包与单包构建）。
 * @param options - 项目根（`/` 开头的 pattern 需要）。
 * @returns rolldown 插件。
 */
export function importMetaGlobPlugin(options: ImportMetaGlobPluginOptions = {}): Plugin {
  return {
    name: "dsh-import-meta-glob",
    async transform(code: string, id: string) {
      if (!code.includes("import.meta.glob")) return null;
      // 虚拟模块（`\0…`）不是文件路径：相对 pattern 解析不了，交回原来的代码。
      const file = id.replace(/\?.*$/u, "");
      if (file.startsWith("\0") || !file.startsWith("/")) return null;
      const imports: string[] = [];
      const maps: string[] = [];
      let output = "";
      let cursor = 0;
      let callIndex = 0;
      let scan = 0;
      for (;;) {
        if (scan >= code.length) break;
        const ch = code[scan] ?? "";
        // 字符串 / 模板串 / 注释 / 正则字面量里的 `import.meta.glob` 是文本，不是调用（本文件自己的
        // 错误消息里就写着它）：整段跳过，只在代码区识别调用。
        if (ch === '"' || ch === "'" || ch === "`") {
          scan = tryReadString(code, scan) ?? scan + 1;
          continue;
        }
        if (ch === "/" && (code[scan + 1] === "/" || code[scan + 1] === "*")) {
          scan = skipTrivia(code, scan);
          continue;
        }
        if (ch === "/" && regexCanStartAfter(code, scan)) {
          const regexEnd = readRegExp(code, scan);
          if (regexEnd !== undefined) {
            scan = regexEnd;
            continue;
          }
        }
        if (!code.startsWith(GLOB_CALL, scan) || isIdentifierPart(code[scan - 1] ?? "")) {
          scan += 1;
          continue;
        }
        const index = skipTrivia(code, scan + GLOB_CALL.length);
        if (code[index] !== "(") {
          // 不是调用（例如 `import.meta.glob?.()` 或赋值）：留给下游看真实的语法错。
          scan += GLOB_CALL.length;
          continue;
        }
        const call = readCallArguments(code, index);
        const parsed = parseCallArguments(call.args);
        const all: GlobMatch[] = [];
        for (const pattern of parsed.patterns) {
          all.push(...(await matchPattern(file, pattern, options.root)));
        }
        const deduped = [...new Map(all.map((match) => [match.key, match] as const)).values()];
        const mapName = `__dsh_glob_${String(callIndex)}`;
        const entries: string[] = [];
        for (const [matchIndex, match] of deduped.entries()) {
          this.addWatchFile(match.file);
          if (parsed.eager) {
            const binding = `${mapName}_${String(matchIndex)}`;
            imports.push(`import * as ${binding} from ${JSON.stringify(match.specifier)};`);
            entries.push(`${JSON.stringify(match.key)}: ${binding}`);
          } else {
            entries.push(
              `${JSON.stringify(match.key)}: () => import(${JSON.stringify(match.specifier)})`,
            );
          }
        }
        maps.push(`const ${mapName} = { ${entries.join(", ")} };`);
        output += code.slice(cursor, scan) + mapName;
        cursor = call.end;
        callIndex += 1;
        scan = call.end;
      }
      output += code.slice(cursor);
      if (callIndex === 0) return null;
      return { code: [...imports, ...maps, output].join("\n"), map: null };
    },
  };
}
