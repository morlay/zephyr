// 图标包（`lucide-react` / `simple-icons`）的**按需内联**：与 `zephyr-dev/src/cordis-assets/icon-inline.ts` **逐字同形**
// （除本文件没有的 import 路径差异）——具名导入原样留在源码里，由这一层把它换成**同文件内的
// 内联定义**——产物里没有这两个包的模块（dev 不产生逐图标的 `@modules` 请求，build 不出现整包产物）。
//
// 为什么在打包链做而不是手工把字形抄进源码：源码就是 `import { Search } from "lucide-react"`，读得懂、
// 类型来自包本身；内联只是「产物形态」的事（与 `.css.ts` 走 vanilla-css 内联注入同理）。
//
// 数据从**已安装的包**里读（按被处理文件的解析基准找包根，同一包根 / 图标只读一次）：
// · `lucide-react`：主入口 `dist/esm/lucide-react.mjs` 的 re-export 给出 `导出名 → 图标文件 kebab`，
//   `dist/esm/icons/<kebab>.mjs` 的 `__iconData` 给出 `name` / `aliases` / `node`（子元素数组文本原样抄）。
// · `simple-icons`：`index.mjs` 里 `export const siXxx={…}` 的对象字面量原样抄（`get svg()` 改成自包含版）。
//
// 只处理**具名导入**（可带 `as` 与 `type` 条目）：`import type …` / default / namespace / `export … from` 原样放行
// （真用到那些形态时下游会照常取整包——不是静默错，只是没内联）。
import { readFile } from "node:fs/promises";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Plugin } from "rolldown";

/** 具名导入的图标包（`import { a, b as c } from "<pkg>"`；`import type …` 不匹配，原样放行）。 */
const NAMED_ICON_IMPORT =
  /^[ \t]*import\s*\{([^}]*)\}\s*from\s*(["'])(lucide-react|simple-icons)\2\s*;?[ \t]*\r?\n?/gmu;

/** 内联 helper 的两个名字（带前缀：不与用户代码/其它库撞）。 */
const CREATE_ELEMENT = "__zephyrInlineCreateElement";
const LUCIDE_FACTORY = "__zephyrInlineLucideIcon";

/** 内联 helper 的 import 行（插在第一个 lucide 定义之前）。 */
const REACT_IMPORT = `import { createElement as ${CREATE_ELEMENT} } from "react";`;

/**
 * lucide 图标组件的内联工厂：与 lucide 自己的 `Icon` 同形（默认属性 / class 合并 / `aria-hidden` 缺省 / 透传 props），
 * 只是不读 `LucideProvider` 的 context（默认 24px、2px 描边）。
 */
const LUCIDE_FACTORY_CODE = [
  `const ${LUCIDE_FACTORY} = (name, aliases, node) => function Icon(props) {`,
  "  const { size, width, height, strokeWidth, color, className, absoluteStrokeWidth, nonScalingStroke, ...rest } = props;",
  "  const edge = size ?? 24;",
  "  const baseWidth = strokeWidth ?? 2;",
  "  const stroke = absoluteStrokeWidth ? (Number(baseWidth) * 24) / Number(size ?? width ?? 24) : baseWidth;",
  '  const classes = ["lucide", "lucide-" + name];',
  '  for (const alias of aliases) classes.push("lucide-" + alias);',
  '  if (typeof className === "string") classes.push(...className.split(" ").filter(Boolean));',
  '  const accessible = Object.keys(rest).some((key) => key.startsWith("aria-") || key === "role" || key === "title");',
  `  return ${CREATE_ELEMENT}("svg", {`,
  '    xmlns: "http://www.w3.org/2000/svg",',
  "    width: width ?? edge,",
  "    height: height ?? edge,",
  '    viewBox: "0 0 24 24",',
  '    fill: "none",',
  '    stroke: color ?? "currentColor",',
  "    strokeWidth: stroke,",
  '    strokeLinecap: "round",',
  '    strokeLinejoin: "round",',
  '    className: classes.join(" "),',
  '    ...(accessible ? {} : { "aria-hidden": "true" }),',
  "    ...rest,",
  "  }, node.map(([tag, attrs]) => " +
    CREATE_ELEMENT +
    '(tag, nonScalingStroke ? { vectorEffect: "non-scaling-stroke", ...attrs } : { ...attrs })));',
  "};",
].join("\n");

/** `simple-icons` 的 `svg` getter：原包用模块级常量拼字符串，内联时换成自包含版（值同原实现）。 */
const SIMPLE_ICON_SVG_GETTER =
  'get svg(){return \'<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>\'+this.title+\'</title><path d="\'+this.path+\'"/></svg>\'}';

/** 一条具名导入条目（`type X` 只记类型：运行时丢掉）。 */
interface ImportEntry {
  readonly imported: string;
  readonly local: string;
  readonly typeOnly: boolean;
}

/** 插件选项。 */
export interface IconInlinePluginOptions {
  /** 解析基准（被处理文件不是文件路径时回退到这里，如虚拟模块）。缺省 `process.cwd()`。 */
  readonly root?: string;
}

/** 字符串字面量扫到下一下标（跳过 `\` 转义）。 */
function skipString(source: string, start: number): number {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length) {
    const ch = source[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === quote) return index + 1;
    index += 1;
  }
  return source.length;
}

/**
 * 从 `open` 处的括号起配对到对应的闭括号（字符串里的括号跳过）。
 * @param source - 文本。
 * @param open - 开括号的下标。
 * @returns 闭括号的下标；找不到 `undefined`。
 */
function matchClose(source: string, open: number): number | undefined {
  const openChar = source[open];
  const closeChar = openChar === "{" ? "}" : openChar === "[" ? "]" : openChar === "(" ? ")" : "";
  if (closeChar === "") return undefined;
  let depth = 0;
  let index = open;
  while (index < source.length) {
    const ch = source[index];
    if (ch === '"' || ch === "'" || ch === "`") {
      index = skipString(source, index);
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return undefined;
}

/** 一条具名导入的条目（`type ` 前缀只记类型；别名 `X as Y` 取本地名）。 */
function entriesOf(body: string): ImportEntry[] {
  const out: ImportEntry[] = [];
  for (const raw of body.split(",")) {
    const item = raw.trim();
    if (item === "") continue;
    const typeOnly = /^type\s+/u.test(item);
    const matched = /^(\w+)(?:\s+as\s+(\w+))?$/u.exec(item.replace(/^type\s+/u, ""));
    if (matched?.[1] === undefined) continue;
    out.push({ imported: matched[1], local: matched[2] ?? matched[1], typeOnly });
  }
  return out;
}

/** 包根缓存（`包名::解析基准目录` → 包根；找不到也记 `undefined`）。 */
const packageRoots = new Map<string, string | undefined>();

/** 按被处理文件的基准找包根（node 的 ESM 解析；与联邦链 `packageRootOf` 同一份语义）。 */
async function packageRootOf(
  name: string,
  importer: string,
  root: string,
): Promise<string | undefined> {
  const base = importer.startsWith("/") ? importer : join(root, "package.json");
  const key = `${name}::${dirname(base)}`;
  if (packageRoots.has(key)) return packageRoots.get(key);
  let manifest: string | undefined;
  try {
    manifest = findPackageJSON(name, pathToFileURL(base).href);
  } catch {
    manifest = undefined;
  }
  const found = manifest === undefined ? undefined : dirname(manifest);
  packageRoots.set(key, found);
  return found;
}

/** 包根 → `导出名 → 图标文件 kebab`（主入口的 re-export：一行一个图标文件）。 */
const lucideIndexes = new Map<string, Map<string, string>>();

/** 取 lucide 的导出名 → kebab 表（同一包根只解析一次）。 */
async function lucideKebabMapOf(packageRoot: string): Promise<Map<string, string>> {
  const cached = lucideIndexes.get(packageRoot);
  if (cached !== undefined) return cached;
  const entry = await readFile(join(packageRoot, "dist/esm/lucide-react.mjs"), "utf8");
  const map = new Map<string, string>();
  for (const matched of entry.matchAll(
    /export\s*\{([^}]*)\}\s*from\s*["']\.\/icons\/([^"']+)\.mjs["']/gu,
  )) {
    for (const part of (matched[1] ?? "").split(",")) {
      const name = /default as (\w+)/u.exec(part)?.[1];
      if (name !== undefined && matched[2] !== undefined) map.set(name, matched[2]);
    }
  }
  lucideIndexes.set(packageRoot, map);
  return map;
}

/** 一个 lucide 字形的内联素材（文本形态：直接进产物）。 */
interface LucideGlyph {
  readonly name: string;
  readonly aliases: string;
  readonly node: string;
}

/** 图标文件 → 字形素材（同一图标只读一次）。 */
const lucideGlyphs = new Map<string, LucideGlyph | undefined>();

/** 取一个 lucide 图标的数据（`__iconData` 的 `name` / `aliases` / `node` 原文）。 */
async function lucideGlyphOf(packageRoot: string, name: string): Promise<LucideGlyph | undefined> {
  const kebab = (await lucideKebabMapOf(packageRoot)).get(name);
  if (kebab === undefined) return undefined;
  const file = join(packageRoot, "dist/esm/icons", `${kebab}.mjs`);
  if (lucideGlyphs.has(file)) return lucideGlyphs.get(file);
  const text = await readFile(file, "utf8").catch(() => undefined);
  const nameLiteral =
    text === undefined ? undefined : /name:\s*("(?:[^"\\]|\\.)*")/u.exec(text)?.[1];
  const nodeAt = text === undefined ? -1 : text.indexOf("node:");
  const nodeOpen = nodeAt < 0 || text === undefined ? -1 : text.indexOf("[", nodeAt);
  const nodeClose = nodeOpen < 0 || text === undefined ? undefined : matchClose(text, nodeOpen);
  if (nameLiteral === undefined || text === undefined || nodeClose === undefined) {
    lucideGlyphs.set(file, undefined);
    return undefined;
  }
  const aliasesAt = text.indexOf("aliases:");
  const aliasesOpen = aliasesAt < 0 ? -1 : text.indexOf("[", aliasesAt);
  const aliasesClose = aliasesOpen < 0 ? undefined : matchClose(text, aliasesOpen);
  const glyph: LucideGlyph = {
    name: nameLiteral.slice(1, -1),
    aliases:
      aliasesClose === undefined || aliasesOpen < 0
        ? "[]"
        : text.slice(aliasesOpen, aliasesClose + 1),
    node: text.slice(nodeOpen, nodeClose + 1),
  };
  lucideGlyphs.set(file, glyph);
  return glyph;
}

/** 包根 → `index.mjs` 正文（5 MB，每个包根读一次）。 */
const simpleIconsIndexes = new Map<string, string>();

/** `包根::导出名` → 内联对象文本。 */
const simpleIconsData = new Map<string, string | undefined>();

/** 取一个 `simple-icons` 图标的数据对象文本（`get svg()` 换成自包含版）。 */
async function simpleIconDataOf(packageRoot: string, name: string): Promise<string | undefined> {
  const key = `${packageRoot}::${name}`;
  if (simpleIconsData.has(key)) return simpleIconsData.get(key);
  let index = simpleIconsIndexes.get(packageRoot);
  if (index === undefined) {
    index = await readFile(join(packageRoot, "index.mjs"), "utf8").catch(() => "");
    simpleIconsIndexes.set(packageRoot, index);
  }
  // barrel 是 `export const siA={…},siB={…},…;`（只有第一个带 `export const`）：按 `<名字> = {` 找，
  // 并要求前一个字符是声明边界（`,` / 空白 / `;`）——别把 `mySiGithub={` 这类当成它。
  let open = -1;
  let from = 0;
  for (;;) {
    const at = index.indexOf(`${name}={`, from);
    if (at < 0) break;
    if (/[,\s;]/u.test(index[at - 1] ?? "")) {
      open = index.indexOf("{", at);
      break;
    }
    from = at + 1;
  }
  const close = open < 0 ? undefined : matchClose(index, open);
  if (close === undefined) {
    simpleIconsData.set(key, undefined);
    return undefined;
  }
  let data = index.slice(open, close + 1);
  const getterAt = data.indexOf("get svg()");
  if (getterAt >= 0) {
    const brace = data.indexOf("{", getterAt);
    const getterEnd = brace < 0 ? undefined : matchClose(data, brace);
    if (getterEnd !== undefined)
      data = data.slice(0, getterAt) + SIMPLE_ICON_SVG_GETTER + data.slice(getterEnd + 1);
  }
  simpleIconsData.set(key, data);
  return data;
}

/**
 * 图标包按需内联插件（dev vite / 联邦预打包 / 单包构建 / vitest 共用这一份）。
 * @param options - 解析基准（缺省 `process.cwd()`）。
 * @returns rolldown / vite 插件。
 */
export function iconInlinePlugin(options: IconInlinePluginOptions = {}): Plugin {
  const root = options.root ?? process.cwd();
  return {
    name: "dsh-icon-inline",
    async transform(code: string, id: string) {
      const inlined = await inlineIconsIn(code, id, root);
      return inlined === undefined ? null : { code: inlined, map: null };
    },
  };
}

/**
 * 把一份源码里的图标具名导入换成同文件内的内联定义（插件 `transform` 的全部逻辑，单独导出给判据直接调）。
 * @param code - 源码。
 * @param id - 模块 id（可能是带查询串的路径或虚拟 id）。
 * @param root - 解析基准（缺省 `process.cwd()` 用不到：调用方给）。
 * @returns 改写后的源码；没有可内联的导入时 `undefined`（调用方放行）。
 */
export async function inlineIconsIn(
  code: string,
  id: string,
  root: string,
): Promise<string | undefined> {
  if (!code.includes("lucide-react") && !code.includes("simple-icons")) return undefined;
  const file = id.replace(/\?.*$/u, "");
  if (!/\.[cm]?[jt]sx?$/u.test(file)) return undefined;
  const matches = [...code.matchAll(NAMED_ICON_IMPORT)];
  if (matches.length === 0) return undefined;
  let output = "";
  let cursor = 0;
  let lucideHelper = false;
  for (const matched of matches) {
    const statement = matched[0];
    const body = matched[1] ?? "";
    const specifier = matched[3];
    const at = matched.index;
    if (specifier === undefined || at === undefined) continue;
    const packageRoot = await packageRootOf(specifier, file, root);
    if (packageRoot === undefined) continue;
    const definitions: string[] = [];
    for (const entry of entriesOf(body)) {
      if (entry.typeOnly) continue;
      if (specifier === "lucide-react") {
        const glyph = await lucideGlyphOf(packageRoot, entry.imported);
        if (glyph === undefined) continue;
        definitions.push(
          `const ${entry.local} = ${LUCIDE_FACTORY}(${JSON.stringify(glyph.name)}, ${glyph.aliases}, ${glyph.node});`,
        );
      } else {
        const data = await simpleIconDataOf(packageRoot, entry.imported);
        if (data === undefined) continue;
        definitions.push(`const ${entry.local} = ${data};`);
      }
    }
    if (definitions.length === 0) continue;
    const helper = specifier === "lucide-react" && !lucideHelper;
    if (helper) lucideHelper = true;
    output += code.slice(cursor, at);
    if (helper) output += `${REACT_IMPORT}\n${LUCIDE_FACTORY_CODE}\n`;
    output += `${definitions.join("\n")}\n`;
    cursor = at + statement.length;
  }
  if (cursor === 0) return undefined;
  output += code.slice(cursor);
  return output;
}
