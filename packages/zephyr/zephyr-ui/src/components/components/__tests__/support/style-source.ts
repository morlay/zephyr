// 样式源抽取器（node 环境）：把「上游选择器 → ui-sdk 落点」映射里上游那一半从样式源码里现抽，
// 不在代码里手抄名单。上游 `ui-primitives` 的 `*.module.css` 是唯一权威：它新增 / 改名一条状态选择器，
// 覆盖判据会自己看见（`__tests__/style-adaptation.spec.ts`）。

import { readFile } from "node:fs/promises";

/** 仓库根（由本文件的 URL 解析，不依赖进程 cwd）。 */
export const REPO_ROOT = new URL("../../../../../../../../", import.meta.url);

/** 本包组件目录（`src/components/components/`）。 */
export const COMPONENTS_DIR = new URL("../../", import.meta.url);

/** 读仓库根相对路径的一份样式源。 */
export async function readSource(relativeToRoot: string): Promise<string> {
  return await readFile(new URL(relativeToRoot, REPO_ROOT), "utf8");
}

/** 读本包组件目录下的一份样式源。 */
export async function readOwn(relativeToComponents: string): Promise<string> {
  return await readFile(new URL(relativeToComponents, COMPONENTS_DIR), "utf8");
}

/** 去掉注释。 */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//gu, "");
}

/** 按顶层逗号拆（括号与方括号里的逗号不拆）。 */
function splitTopLevel(list: string): readonly string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < list.length; index += 1) {
    const ch = list[index];
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push(list.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(list.slice(start));
  return parts;
}

/** 归一化一条选择器：压空白、去掉属性值两侧的引号（本包与上游的引号风格不同）。 */
export function normalizeSelector(selector: string): string {
  return selector
    .replace(/\s+/gu, " ")
    .replace(/\[([^\]]*?)=(["'])([^"']*)\2\]/gu, "[$1=$3]")
    .trim();
}

/** 一份样式源里所有规则头（顶层逗号拆开、归一化、去重、排序）。 */
export function selectorsOf(css: string): readonly string[] {
  const out = new Set<string>();
  for (const match of stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
    const head = (match[1] ?? "").trim();
    if (head.startsWith("@")) continue;
    for (const part of splitTopLevel(head)) {
      const selector = normalizeSelector(part);
      if (selector !== "") out.add(selector);
    }
  }
  return [...out].sort();
}

/** 交互伪类：靠指针 / 焦点 / 禁用态驱动的那些（属性变体之外最容易漏适配的一列）。 */
const INTERACTION = /:(?:hover|active|focus-visible|focus-within|focus|disabled|checked)\b/u;

/** 属性 / 状态变体：`[aria-*]` 或 `[data-*]`。 */
const VARIANT = /\[(?:aria|data)-[^\]]*\]/u;

/** 这条选择器是不是「状态 / 变体选择器」。 */
export function isStateSelector(selector: string): boolean {
  return INTERACTION.test(selector) || VARIANT.test(selector);
}

/** 这条选择器是不是靠交互伪类（而不是属性变体）。 */
export function isInteractionSelector(selector: string): boolean {
  return INTERACTION.test(selector);
}

/** 一份样式源里的状态 / 变体选择器（去重、排序）。 */
export function stateSelectorsOf(css: string): readonly string[] {
  return selectorsOf(css).filter(isStateSelector);
}

/** 一份样式源里「含给定类名之一」的选择器（业务包那张大表只抽我们搬的那几个类）。 */
/** 一份样式源里「含给定类名之一」的选择器（业务包那张大表只抽我们搬的那几个类；类名按边界匹配，
 * `.tab` 不会命中 `.tabs` / `.tabLabel`）。 */
export function selectorsMentioning(css: string, classNames: readonly string[]): readonly string[] {
  const patterns = classNames.map(
    (name) => new RegExp(`\\.${name.replace(/[^\w-]/gu, "")}(?![\\w-])`, "u"),
  );
  return selectorsOf(css).filter((selector) => patterns.some((pattern) => pattern.test(selector)));
}

/** 取某条选择器的规则块正文（归一化比对，逗号列表里的单个选择器也算命中；没有这块就返回 `null`）。 */
export function ruleBodyOf(css: string, selector: string): string | null {
  const wanted = normalizeSelector(selector);
  for (const match of stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
    const head = (match[1] ?? "").trim();
    if (head.startsWith("@")) continue;
    if (splitTopLevel(head).some((part) => normalizeSelector(part) === wanted)) {
      return match[2] ?? "";
    }
  }
  return null;
}

/** 一份样式源里有没有这条选择器的规则块（归一化比对）。 */
export function hasRule(css: string, selector: string): boolean {
  return selectorsOf(css).includes(normalizeSelector(selector));
}
