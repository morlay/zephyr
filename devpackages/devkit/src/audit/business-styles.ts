// 业务 UI 不写样式：`packages/agent/**` 与 `packages/agent-ex/**` 的 UI 只组合 `@morlay/zephyr-ui` 的组件与原语
// （`Stack` / `Row` / `Text` / `Button` / `PageLayout` …）——能由 props 表达的布局与视觉一律走 props；
// 确需布局细节写同目录 `*.css.ts`（vanilla-extract `style()` + our vars）。
//
// **为什么是工具**：zephyr-ui 的写法规范早就写着「业务插件只组合、不写样式」，但那只是文档 ——
// 业务域仍留着 4 个自研 `*.module.css`（330 行）、一个视图里 16 处内联 `style` 与几十处上游 `--dsw-*` 变量。
// 文档不红的东西会一直长回来：这里把四条判死（范围 = 两层业务包的 `src/**`）：
//   1. `style-file`：无自研 `*.module.css` / 裸 `*.css`（`*.css.ts` 可以）；
//   2. `inline-style`：`.tsx` 无 JSX `style=` 属性（布局细节写 `*.css.ts` 并给 `className`）；
//   3. `upstream-var`：源码（注释除外）无 `--dsw-*`；`--dsh-*` 只许 `STYLE_VAR_ALLOW` 里登记的运行时契约，`.css.ts` 一个都不许；
//   4. `bare-literal`：`.css.ts` 的受管属性（颜色 / 字号 / 行高 / 字重 / 间距 / 圆角 / 阴影）不写裸字面量，须走 `vars.*` 或允许清单。
//
// 反例（都会红）：`x.module.css`、`<div style={{ padding: 4 }}>`、`color: "var(--dsw-alias-label-tertiary)"`、`padding: "6px 0"`。
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "oxc-parser";
import { astNodeOf, propertyOf, stringOf } from "../shape.ts";

/** 判据范围的两层（`packages/<层>/<包>/src/**`）。 */
export const BUSINESS_STYLE_LAYERS: readonly string[] = ["agent", "agent-ex"];

/** 不进扫描的目录名（产物与依赖）。 */
const SKIP_DIRS: ReadonlySet<string> = new Set(["node_modules", "dist", "lib", "target", ".tmp"]);

/** 一条违规的规名。 */
export type BusinessStyleRule = "style-file" | "inline-style" | "upstream-var" | "bare-literal";

/** 一条业务样式违规。 */
export interface BusinessStyleViolation {
  /** 仓库相对路径（`/` 分隔）。 */
  readonly file: string;
  /** 1-based 行号。 */
  readonly line: number;
  /** 哪一条规则。 */
  readonly rule: BusinessStyleRule;
  /** 命中的原文（变量名 / 属性与值 / 文件）。 */
  readonly what: string;
  /** 怎么改。 */
  readonly advice: string;
}

/** `--dsh-*` 的白名单条目：只给运行期跨文件契约（上游主题 / 滚动条这类）。 */
export interface StyleVarAllowance {
  /** 变量名（`--dsh-…`）。 */
  readonly name: string;
  /** 为什么必须有（运行时契约在哪被谁消费）。 */
  readonly why: string;
}

/**
 * `--dsh-*` 白名单：路径 → 变量名与理由。当前为空（业务域已清零）——加条目先答一句：
 * 这个变量是不是**运行期跨文件契约**（有别人按名字读它）？不是就别写，换 our vars。
 */
export const STYLE_VAR_ALLOW: ReadonlyMap<string, StyleVarAllowance> = new Map<
  string,
  StyleVarAllowance
>();

/** 违规文案：自研样式文件。 */
const ADVICE_STYLE_FILE =
  "业务 UI 不写样式：删掉自研 `*.module.css` / `*.css` —— 能由 `@morlay/zephyr-ui` 的 `Stack` / `Row` / `Text` / `Button` 等 props 表达的改用组件，确需布局细节写同目录 `*.css.ts`（vanilla-extract `style()` + our vars）。";

/** 违规文案：内联 `style=`。 */
const ADVICE_INLINE_STYLE =
  "业务 UI 不用 JSX `style=`：用组件 / 原语的 props（`gap` / `pad` / `tone` / `size` / `weight` …）表达；布局细节写同目录 `*.css.ts` 并给 `className`。";

/** 违规文案：上游变量。 */
const ADVICE_UPSTREAM_VAR =
  "业务不读上游变量：颜色 / 字号 / 间距换 our vars（`vars.color.semantic.*`、`vars.typography.*`、`vars.space.*`、`vars.radius.*`）；" +
  "`--dsh-*` 只有登记在 `business-styles.ts` 的 `STYLE_VAR_ALLOW` 里的运行时契约才许用（`.css.ts` 一个都不许）。";

/** 违规文案：`.css.ts` 裸字面量。 */
const ADVICE_BARE_LITERAL =
  "业务 `.css.ts` 的受管属性（颜色 / 字号 / 行高 / 字重 / 间距 / 圆角 / 阴影）走 our vars（`vars.color.semantic.*` / " +
  "`vars.space.*` / `vars.typography.*` / `vars.radius.*` / `vars.shadow.*`）；只允许字面量 `0`、`0.5px` / `1px` 线宽、" +
  "百分比、`auto`、`none`、`transparent`、`currentColor`、`inherit`、`calc(...)`。";

/** 受管属性（camelCase，`*.css.ts` 的对象键）：颜色 / 字号 / 行高 / 字重 / 间距 / 圆角 / 阴影。 */
const MANAGED_PROPS: ReadonlySet<string> = new Set([
  "color",
  "background",
  "backgroundColor",
  "borderColor",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "borderInlineColor",
  "borderBlockColor",
  "outlineColor",
  "textDecorationColor",
  "caretColor",
  "fill",
  "stroke",
  "fontSize",
  "lineHeight",
  "fontWeight",
  "letterSpacing",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "paddingInline",
  "paddingInlineStart",
  "paddingInlineEnd",
  "paddingBlock",
  "paddingBlockStart",
  "paddingBlockEnd",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "marginInline",
  "marginInlineStart",
  "marginInlineEnd",
  "marginBlock",
  "marginBlockStart",
  "marginBlockEnd",
  "gap",
  "rowGap",
  "columnGap",
  "borderRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomLeftRadius",
  "borderBottomRightRadius",
  "boxShadow",
  "textShadow",
]);

/** 允许的裸字面量（与 zephyr-ui 的样式口径同一张单子）。 */
const LITERAL_ALLOW: readonly RegExp[] = [
  /^0$/u,
  /^0\.5px$/u,
  /^1px$/u,
  /^-?\d+(?:\.\d+)?%$/u,
  /^auto$/u,
  /^none$/u,
  /^transparent$/u,
  /^currentColor$/u,
  /^inherit$/u,
  /^initial$/u,
  /^unset$/u,
  /^calc\(.*\)$/u,
];

/**
 * 这条路径在不在判据范围里（`packages/agent/<包>/src/**` 与 `packages/agent-ex/<包>/src/**`）。
 * @param path - 仓库相对路径（`/` 分隔）。
 * @returns 在范围里为 `true`。
 */
export function isBusinessStyleCheckedPath(path: string): boolean {
  const segments = path.split("/");
  if (segments.some((part) => SKIP_DIRS.has(part))) return false;
  if (segments[0] !== "packages") return false;
  if (!BUSINESS_STYLE_LAYERS.includes(segments[1] ?? "")) return false;
  return segments[2] !== undefined && segments[2] !== "" && segments[3] === "src";
}

/**
 * 某个偏移所在的行号（1-based）。
 * @param text - 文件全文。
 * @param offset - 字符偏移。
 * @returns 行号。
 */
function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset && index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

/**
 * 去掉注释（`//` 与 `/* … *\/`）：判据只看代码 —— 注释里提上游变量名与出处是说明文字，不算引用。
 * 保留换行，行号与原文一致。
 * @param source - 文件全文。
 * @returns 注释被替换成空格的同形文本。
 */
export function withoutComments(source: string): string {
  const out: string[] = [];
  let index = 0;
  while (index < source.length) {
    const ch = source[index];
    const next = source[index + 1];
    if (ch === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") {
        out.push(" ");
        index += 1;
      }
      continue;
    }
    if (ch === "/" && next === "*") {
      out.push(" ", " ");
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        out.push(source[index] === "\n" ? "\n" : " ");
        index += 1;
      }
      if (index < source.length) {
        out.push(" ", " ");
        index += 2;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      out.push(ch);
      index += 1;
      while (index < source.length) {
        const current = source[index];
        out.push(current ?? "");
        index += 1;
        if (current === "\\" && index < source.length) {
          out.push(source[index] ?? "");
          index += 1;
          continue;
        }
        if (current === quote) break;
      }
      continue;
    }
    out.push(ch ?? "");
    index += 1;
  }
  return out.join("");
}

/**
 * 源码里（已去注释）的上游变量名与行号。
 * @param code - 去注释后的源码。
 * @returns 命中（变量名与行号）。
 */
function upstreamVarsOf(code: string): readonly { readonly line: number; readonly name: string }[] {
  const out: { readonly line: number; readonly name: string }[] = [];
  for (const matched of code.matchAll(/--(?:dsw|dsh)-[A-Za-z0-9-]+/gu)) {
    out.push({ line: lineAt(code, matched.index ?? 0), name: matched[0] });
  }
  return out;
}

/**
 * 一处属性赋值右侧的值文本（去引号）。
 * @param code - 去注释后的源码。
 * @param start - 值的起始偏移（冒号之后）。
 * @returns 值文本；读不到给 `undefined`。
 */
function valueAt(code: string, start: number): string | undefined {
  let index = start;
  while (index < code.length && /\s/u.test(code[index] ?? "")) index += 1;
  const first = code[index];
  if (first === undefined) return undefined;
  if (first === '"' || first === "'" || first === "`") {
    let out = "";
    index += 1;
    while (index < code.length) {
      const ch = code[index];
      index += 1;
      if (ch === "\\") {
        out += code[index] ?? "";
        index += 1;
        continue;
      }
      if (ch === first) break;
      out += ch ?? "";
    }
    return out;
  }
  let out = "";
  while (index < code.length) {
    const ch = code[index] ?? "";
    if (ch === "," || ch === "\n" || ch === "}" || ch === ";") break;
    out += ch;
    index += 1;
  }
  return out.trim();
}

/**
 * 一个值文本是否走 our vars 或允许字面量。
 * @param raw - 值文本。
 * @returns 合规为 `true`。
 */
function valuePasses(raw: string): boolean {
  if (raw.includes("vars.") || raw.includes("var(--zui-")) return true;
  const tokens = raw.split(/\s+/u).filter((token) => token !== "");
  if (tokens.length === 0) return true;
  return tokens.every((token) => LITERAL_ALLOW.some((pattern) => pattern.test(token)));
}

/**
 * 一份 `.css.ts` 里的裸字面量（受管属性）。
 * @param file - 仓库相对路径。
 * @param code - 去注释后的源码。
 * @returns 违规清单。
 */
function bareLiteralsOf(file: string, code: string): readonly BusinessStyleViolation[] {
  const out: BusinessStyleViolation[] = [];
  for (const matched of code.matchAll(/\b([A-Za-z][A-Za-z0-9]*)\s*:/gu)) {
    const prop = matched[1];
    if (prop === undefined || !MANAGED_PROPS.has(prop)) continue;
    const raw = valueAt(code, (matched.index ?? 0) + matched[0].length);
    if (raw === undefined || valuePasses(raw)) continue;
    out.push({
      file,
      line: lineAt(code, matched.index ?? 0),
      rule: "bare-literal",
      what: prop + ": " + JSON.stringify(raw),
      advice: ADVICE_BARE_LITERAL,
    });
  }
  return out;
}

/**
 * 一份 `.tsx` 里的 JSX `style=` 属性（内联样式，含 `style={常量}`）。
 * @param file - 仓库相对路径。
 * @param text - 文件全文。
 * @returns 违规清单。
 */
async function inlineStylesOf(
  file: string,
  text: string,
): Promise<readonly BusinessStyleViolation[]> {
  const out: BusinessStyleViolation[] = [];
  const program = astNodeOf((await parse(file, text)).program, `解析 ${file}`);
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    if (
      propertyOf(node, "type") === "JSXAttribute" &&
      stringOf(propertyOf(node, "name"), "name") === "style"
    ) {
      const start = propertyOf(node, "start");
      out.push({
        file,
        line: typeof start === "number" ? lineAt(text, start) : 1,
        rule: "inline-style",
        what: "style=\u2026",
        advice: ADVICE_INLINE_STYLE,
      });
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "type" || key === "start" || key === "end" || key === "parent") continue;
      visit(value);
    }
  };
  visit(program);
  return out;
}

/** 一次全仓扫描的结果。 */
export interface BusinessStyleScan {
  /** 判了多少份文件（扫空 = 绿是假绿）。 */
  readonly files: number;
  /** 违规明细。 */
  readonly violations: readonly BusinessStyleViolation[];
  /** 白名单没跟上的条目（命中不到就删掉它）。 */
  readonly staleAllows: readonly string[];
}

/** 扫描的选项（白名单可注入：用例拿它验白名单机制，真仓库走 `STYLE_VAR_ALLOW`）。 */
export interface BusinessStyleScanOptions {
  readonly allowVar?: ReadonlyMap<string, StyleVarAllowance>;
}

/**
 * 递归列业务两层的 `src` 下的全部文件（相对仓库根、`/` 分隔、排好序）。
 * @param root - 仓库根（绝对路径）。
 * @returns 文件路径。
 */
export async function businessStyleFilesOf(root: string): Promise<readonly string[]> {
  const out: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const next = prefix + "/" + entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(join(dir, entry.name), next);
      } else {
        out.push(next);
      }
    }
  };
  for (const layer of BUSINESS_STYLE_LAYERS) {
    const layerDir = join(root, "packages", layer);
    for (const pkg of await readdir(layerDir, { withFileTypes: true }).catch(() => [])) {
      if (!pkg.isDirectory()) continue;
      await walk(join(layerDir, pkg.name, "src"), "packages/" + layer + "/" + pkg.name + "/src");
    }
  }
  return out.sort();
}

/**
 * 扫一个仓库的业务两层 UI。
 * @param root - 仓库根的绝对路径。
 * @param options - 白名单注入（缺省 `STYLE_VAR_ALLOW`）。
 * @returns 份数、违规与没跟上的白名单条目。
 */
export async function scanBusinessStyles(
  root: string,
  options: BusinessStyleScanOptions = {},
): Promise<BusinessStyleScan> {
  const files = await businessStyleFilesOf(root);
  const allowVar = options.allowVar ?? STYLE_VAR_ALLOW;
  const violations: BusinessStyleViolation[] = [];
  const seenAllows = new Set<string>();
  for (const file of files) {
    const text = await readFile(join(root, file), "utf8");
    // 1. 自研样式文件：`*.module.css` / 裸 `*.css`（`.css.ts` 不是，它不以 `.css` 结尾）。
    if (file.endsWith(".css")) {
      violations.push({
        file,
        line: 1,
        rule: "style-file",
        what: file.slice(file.lastIndexOf("/") + 1),
        advice: ADVICE_STYLE_FILE,
      });
      continue;
    }
    // 2. `.tsx` 的内联 `style=`。
    if (file.endsWith(".tsx")) violations.push(...(await inlineStylesOf(file, text)));
    if (!file.endsWith(".ts") && !file.endsWith(".tsx")) continue;
    const code = withoutComments(text);
    // 3. 上游变量（注释除外）。
    for (const hit of upstreamVarsOf(code)) {
      if (hit.name.startsWith("--dsw-")) {
        violations.push({
          file,
          line: hit.line,
          rule: "upstream-var",
          what: hit.name,
          advice: ADVICE_UPSTREAM_VAR,
        });
        continue;
      }
      // `--dsh-*`：`.css.ts` 一个都不许；其余文件只许白名单里的运行时契约。
      const allowance = allowVar.get(file);
      if (!file.endsWith(".css.ts") && allowance !== undefined && allowance.name === hit.name) {
        seenAllows.add(file);
        continue;
      }
      violations.push({
        file,
        line: hit.line,
        rule: "upstream-var",
        what: hit.name,
        advice: ADVICE_UPSTREAM_VAR,
      });
    }
    // 4. 业务 `*.css.ts` 的裸字面量。
    if (file.endsWith(".css.ts")) violations.push(...bareLiteralsOf(file, code));
  }
  const staleAllows: string[] = [];
  for (const [file, allowance] of allowVar) {
    if (!files.includes(file) || !seenAllows.has(file)) {
      staleAllows.push(
        file +
          "  白名单里的 " +
          allowance.name +
          " 已经不再命中：删掉它（或它在别处被消费就重写 why）",
      );
    }
  }
  return { files: files.length, violations, staleAllows };
}
