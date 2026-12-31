// `.css.ts`（recipe）源的静态解析：把 `variants` / `slots` / `compoundVariants` 的结构从源码里读出来 ——
// 判据用它做「落点在 recipe 里真的存在」与「recipe 的 variants 键在 ui-sdk state / 设计变体词表里」。
//
// 只认我们自己的写法（`recipe({...})` / `slotsRecipe({...})` 的对象字面量）；不做完整 JS 解析，够判据用即可。

/** 一个 `.css.ts` 里 recipe 的结构。 */
export interface RecipeSourceInfo {
  /** `slotsRecipe` 的 slot 名单（单 slot 的 `recipe` 是空数组）。 */
  readonly slots: readonly string[];
  /** 变体名 → 选项名列表。 */
  readonly variants: Readonly<Record<string, readonly string[]>>;
  /** 是否 `slotsRecipe`（多 slot）。 */
  readonly multiSlot: boolean;
}

/** 跳过字符串字面量，返回闭引号之后的位置。 */
function skipString(text: string, start: number): number {
  const quote = text[start];
  let index = start + 1;
  while (index < text.length) {
    const ch = text[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === quote) return index + 1;
    if (quote === "`" && ch === "$" && text[index + 1] === "{") {
      // 模板串里的 `${…}`：按大括号配对称过去。
      let depth = 1;
      index += 2;
      while (index < text.length && depth > 0) {
        const inner = text[index];
        if (inner === "{") depth += 1;
        else if (inner === "}") depth -= 1;
        else if (inner === '"' || inner === "'" || inner === "`") {
          index = skipString(text, index);
          continue;
        }
        index += 1;
      }
      continue;
    }
    index += 1;
  }
  return text.length;
}

/** 从 `start` 处的 `{` 起取配对的花括号正文（不含两端）。 */
function braceBody(text: string, start: number): string | undefined {
  let depth = 0;
  let index = start;
  while (index < text.length) {
    const ch = text[index];
    if (ch === '"' || ch === "'" || ch === "`") {
      index = skipString(text, index);
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start + 1, index);
    }
    index += 1;
  }
  return undefined;
}

/** 找 `name: {`（对象属性）或 `name: [`（数组属性）的正文起点。 */
function propertyStart(text: string, name: string): number | undefined {
  const matched = new RegExp(`\\b${name}\\s*:\\s*([\\[{])`, "u").exec(text);
  if (matched === null) return undefined;
  return (matched.index ?? 0) + matched[0].length - 1;
}

/** 对象 / 数组字面量的顶层键（按顶层逗号切，取 `key:` 的 key；字符串键去引号）。 */
function topLevelKeys(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let index = 0;
  while (index < body.length) {
    const ch = body[index];
    if (ch === '"' || ch === "'" || ch === "`") {
      index = skipString(body, index);
      continue;
    }
    if (ch === "{" || ch === "[" || ch === "(") {
      depth += 1;
      index += 1;
      continue;
    }
    if (ch === "}" || ch === "]" || ch === ")") {
      depth -= 1;
      index += 1;
      continue;
    }
    if (depth === 0) {
      const matched = /^(?:([A-Za-z0-9_$]+)|"([^"]+)"|'([^']+)')\s*:/u.exec(body.slice(index));
      if (matched !== null) {
        out.push(matched[1] ?? matched[2] ?? matched[3] ?? "");
        index += matched[0].length;
        continue;
      }
    }
    index += 1;
  }
  return out;
}

/** 解析一份 `.css.ts` 源里的 recipe 结构（`variants` 的两层键与 `slotsRecipe` 的 slots）。 */
export function parseRecipeSource(text: string): RecipeSourceInfo {
  const multiSlot = /\bslotsRecipe\s*\(/u.test(text);
  const variantsStart = propertyStart(text, "variants");
  const variants: Record<string, readonly string[]> = {};
  if (variantsStart !== undefined) {
    const variantsBody = braceBody(text, variantsStart) ?? "";
    for (const group of topLevelKeys(variantsBody)) {
      // 找到该变体组的 `{`（从 variantsBody 里按 `group:` 定位）。
      const matched = new RegExp(`\\b${group}\\s*:\\s*\\{`, "u").exec(variantsBody);
      const open = matched === null ? undefined : variantsBody.indexOf("{", matched.index);
      const optionsBody = open === undefined ? undefined : braceBody(variantsBody, open);
      variants[group] = optionsBody === undefined ? [] : topLevelKeys(optionsBody);
    }
  }
  const slotsStart = propertyStart(text, "slots");
  const slots: string[] = [];
  if (slotsStart !== undefined) {
    const close = text.indexOf("]", slotsStart);
    const slotsBody = close < 0 ? "" : text.slice(slotsStart + 1, close);
    for (const matched of slotsBody.matchAll(/["']([^"']+)["']/gu)) {
      slots.push(matched[1] ?? "");
    }
  }
  return { slots, variants, multiSlot };
}
