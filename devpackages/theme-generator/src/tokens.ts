// 上游主题变量清单与浅 / 深默认值的唯一解析处（生成 `tokens.generated.ts` 的那一半）。
//
// 清单不手抄：8 张主题样式表里的**声明**（`--dsw-*` 全部 + `--dsh-*` / `--ds-*`）与运行期往 DOM 写的
// 那几个变量（上游 `ui-theme/src/client/styles.ts` 的 DPR 线宽、zephyr-ui `theme-presenter.ts` 的字号 /
// 字体表）都从这里读源抽出；默认值（浅 / 深两套原文）只从样式表的声明里解析。
//
// `--shiki-*` 不进契约：它是语法高亮自成一系的 11 个变量，组件样式不引用。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** 仓库根（本文件在 `devpackages/theme-generator/src/` 下）。 */
export const REPO_ROOT = fileURLToPath(new URL(`../../../`, import.meta.url));

/** 生成物路径（仓库根相对）：契约树（`THEME_TOKEN_NAMES`，`createGlobalThemeContract` 的第一参数）。 */
export const GENERATED_PATH = "packages/zephyr/zephyr-ui/src/theme/tokens.generated.ts";

/** 生成物路径（仓库根相对）：浅 / 深值树（`THEME_VALUES`，leaf 是对 `vars` 的类型安全引用）。 */
export const GENERATED_VALUES_PATH =
  "packages/zephyr/zephyr-ui/src/theme/theme-values.generated.ts";

/**
 * 上游 `ui-theme` 的 8 张主题样式表（仓库根相对）。
 *
 * 顺序与上游 `ui-theme/src/client/styles.ts` 的 import 顺序一致（`scrollbar.css` 必须在
 * `design-platform.css` 之后）；这里只用来定位源文件，顺序不影响「变量名有哪些」。
 */
export const THEME_STYLESHEETS: readonly string[] = [
  "vendor/deepseek-harness/packages/client/ui-theme/src/styles/base.css",
  "vendor/deepseek-harness/packages/client/ui-theme/src/styles/corner-shape.css",
  "vendor/deepseek-harness/packages/client/ui-theme/src/styles/design-platform.css",
  "vendor/deepseek-harness/packages/client/ui-theme/src/styles/focus.css",
  "vendor/deepseek-harness/packages/client/ui-theme/src/styles/onboarding.css",
  "vendor/deepseek-harness/packages/client/ui-theme/src/styles/scrollbar.css",
  "vendor/deepseek-harness/packages/client/ui-theme/src/styles/gradient-shadow-text.css",
  "vendor/deepseek-harness/packages/client/ui-theme/src/styles/shiki.css",
];

/**
 * 运行期写入 DOM 的主题变量（不在 8 张表里声明，但组件样式会引用）。
 *
 * 只抽**字符串字面量**里的变量名：这两个文件里的变量名都是常量或 inline 写法的键。它们没有静态默认值
 * （由 presenter / 插件在运行期写），所以只进契约树、不进默认值表。
 */
export const THEME_RUNTIME_SOURCES: readonly string[] = [
  // `--dsh-hairline-width`（installThemeStyles 按 DPR 写）
  "vendor/deepseek-harness/packages/client/ui-theme/src/client/styles.ts",
  // 字号三档与用户字体表三档（ThemePresenter 写，对齐上游 ui-layout 的同名 presenter）
  "packages/zephyr/zephyr-ui/src/ui/layout/theme-presenter.ts",
];

/**
 * 一套主题：上游变量的前缀 → 语义套名（语义树顶层的那个中性标签）。
 */
export interface ThemeTokenSet {
  /** 上游前缀（`--<前缀>-*` 里的那一段）。 */
  readonly prefix: string;
  /** 语义套名（语义树的顶层键，不是前缀字面量）。 */
  readonly set: string;
}

/**
 * 上游那三套主题：前缀 → 套名的**可配置映射**（改前缀 / 加一套只改这一处）。
 *
 * 上游的 token 按语义本来就是三套：`--dsw-*` 是设计系统（`design`）、`--dsh-*` 是宿主 / 对话（`host`）、
 * `--ds-*` 是基础常量（`base`）。三套各自一棵语义子树（见 `render.ts` 的 `themeTokenPathOf`），前缀本身
 * 不进语义树——它只出现在生成物的名字树（leaf）与注释里。
 */
export const THEME_TOKEN_SETS: readonly ThemeTokenSet[] = [
  { prefix: "dsw", set: "design" },
  { prefix: "dsh", set: "host" },
  { prefix: "ds", set: "base" },
];

/** 契约认的变量前缀（由 {@link THEME_TOKEN_SETS} 派生）。 */
export const THEME_TOKEN_PREFIXES: readonly string[] = THEME_TOKEN_SETS.map((item) => item.prefix);

/** 前缀正则的公共片段（`dsw|dsh|ds`）。 */
const THEME_TOKEN_PREFIX_ALTERNATION = THEME_TOKEN_PREFIXES.join("|");

/** 契约认的变量名（带前缀）。 */
const THEME_TOKEN = new RegExp(`^--(?:${THEME_TOKEN_PREFIX_ALTERNATION})-`, "u");

/** 样式表里声明形式的变量名（`--prefix-name:`）。 */
const DECLARED_TOKEN = new RegExp(
  `(?:^|[\\s{;])(--(?:${THEME_TOKEN_PREFIX_ALTERNATION})-[\\w-]+)\\s*:`,
  "gu",
);

/** 源码字符串字面量里的变量名（`"--prefix-name"`）。 */
const RUNTIME_TOKEN = new RegExp(
  `["'\`](--(?:${THEME_TOKEN_PREFIX_ALTERNATION})-[\\w-]+)["'\`]`,
  "gu",
);

/** 一个 token 的浅 / 深默认值（上游样式表里的原文，可能含 `var(...)` / `color-mix(...)`）。 */
export interface ThemeTokenDefault {
  readonly light: string;
  readonly dark: string;
}

/**
 * 一份样式表里**声明**的主题变量名（去重，不排序）。
 *
 * 只看声明（`--x:`，前一个字符是行首 / 空白 / `{` / `;`）：`var(--x)` 的引用不算，`@property --x` 的
 * 寄存器声明也不算（它不带冒号，变量本体在别处声明）；注释先剥掉，免得示例里的 `--dsw-x:` 混进来。
 * @param css - 样式表全文。
 * @returns 声明的变量名（`--` 开头）。
 */
export function declaredTokenNamesOf(css: string): readonly string[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//gu, " ");
  const names = new Set<string>();
  for (const matched of stripped.matchAll(DECLARED_TOKEN)) {
    const name = matched[1];
    if (name !== undefined && !name.endsWith("-")) names.add(name);
  }
  return [...names];
}

/**
 * 运行期源文件里字符串字面量形式的主题变量名（去重，不排序）。
 * @param source - 源文件全文。
 * @returns 变量名（`--` 开头）。
 */
export function runtimeTokenNamesOf(source: string): readonly string[] {
  const names = new Set<string>();
  for (const matched of source.matchAll(RUNTIME_TOKEN)) {
    const name = matched[1];
    if (name !== undefined) names.add(name);
  }
  return [...names];
}

/** 一条已归位的 CSS 声明（`--name: value`，带它所在的规则选择器）。 */
interface CssDeclaration {
  readonly selector: string;
  readonly name: string;
  readonly value: string;
}

/**
 * 把一份 CSS 拆成 `--name: value` 声明（带规则选择器，at-rule 层跳过）。
 *
 * 手写扫描而不是正则：值可以跨行（`--dsw-elevation-panel` 的阴影列表就是），注释与字符串里的
 * `;` / `{` / `}` 不能当结构；`@property` 与 `@supports` / `@media` 的嵌套要按「最近的非 at 规则选择器」
 * 归位。
 * @param css - 样式表全文。
 * @returns 声明清单（按出现顺序）。
 */
function declarationsOf(css: string): readonly CssDeclaration[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, " ");
  const out: CssDeclaration[] = [];
  const stack: { readonly head: string; readonly at: boolean }[] = [];
  let head = "";
  let quote: string | undefined;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index] ?? "";
    if (quote !== undefined) {
      head += ch;
      if (ch === quote && text[index - 1] !== "\\") quote = undefined;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      head += ch;
      continue;
    }
    if (ch === "{") {
      const trimmed = head.trim();
      stack.push({ head: trimmed, at: trimmed.startsWith("@") });
      head = "";
      continue;
    }
    if (ch === "}") {
      stack.pop();
      head = "";
      continue;
    }
    if (ch === ";") {
      const statement = head.trim();
      head = "";
      const matched = /^(--[a-z0-9-]+)\s*:\s*([\s\S]+)$/u.exec(statement);
      if (matched === null) continue;
      const rule = [...stack].toReversed().find((item) => !item.at);
      if (rule === undefined) continue;
      out.push({
        selector: rule.head,
        name: matched[1] ?? "",
        value: (matched[2] ?? "").replace(/\s+/gu, " ").trim(),
      });
      continue;
    }
    head += ch;
  }
  return out;
}

/**
 * 上游 8 张样式表解析出的**浅 / 深默认值**（token 名 → `{ light, dark }`）。
 *
 * 归类规则（只认「默认值」那几个块）：
 * - 选择器里带 `[data-platform` 的块是平台覆盖（darwin 专属），**不进默认值**；
 * - 带 `[data-ds-dark-theme]` 的块归深色（`body[data-ds-dark-theme]` 与它的元素级覆盖）；
 * - 其余的规则块（`:root` / `body` / `body *`）归浅色。
 *
 * 缺一侧时用另一侧补（`:root` 里的字体 / 圆角 / 焦点环两套同值）；两侧都没声明过的（运行期写的
 * `--dsh-hairline-width` 这类）不进默认值表。
 * @param cssTexts - 样式表全文（顺序即上游加载顺序）。
 * @returns token 名 → 浅 / 深默认值（按名字排序）。
 */
export function parseThemeTokenDefaults(
  cssTexts: readonly string[],
): Readonly<Record<string, ThemeTokenDefault>> {
  const light = new Map<string, string>();
  const dark = new Map<string, string>();
  for (const css of cssTexts) {
    for (const declaration of declarationsOf(css)) {
      if (!THEME_TOKEN.test(declaration.name)) continue;
      if (declaration.selector.includes("data-platform")) continue;
      if (declaration.selector.includes("data-ds-dark-theme"))
        dark.set(declaration.name, declaration.value);
      else light.set(declaration.name, declaration.value);
    }
  }
  const names = [...new Set([...light.keys(), ...dark.keys()])].sort((left, right) =>
    left.localeCompare(right),
  );
  const result: Record<string, ThemeTokenDefault> = {};
  for (const name of names) {
    const lightValue = light.get(name) ?? dark.get(name);
    const darkValue = dark.get(name) ?? light.get(name);
    if (lightValue === undefined || darkValue === undefined) continue;
    result[name] = { light: lightValue, dark: darkValue };
  }
  return result;
}

/**
 * 上游主题的全部变量名（排序去重）。
 * @param root - 仓库根（缺省 {@link REPO_ROOT}）。
 * @returns 排序后的变量名清单。
 */
export async function upstreamThemeTokenNames(
  root: string = REPO_ROOT,
): Promise<readonly string[]> {
  const names = new Set<string>();
  for (const file of THEME_STYLESHEETS) {
    const css = await readFile(join(root, file), "utf8");
    for (const name of declaredTokenNamesOf(css)) names.add(name);
  }
  for (const file of THEME_RUNTIME_SOURCES) {
    const source = await readFile(join(root, file), "utf8");
    for (const name of runtimeTokenNamesOf(source)) names.add(name);
  }
  return [...names].sort((left, right) => left.localeCompare(right));
}

/**
 * 上游主题样式表解析出的浅 / 深默认值（从磁盘读 8 张表）。
 * @param root - 仓库根（缺省 {@link REPO_ROOT}）。
 * @returns token 名 → 浅 / 深默认值。
 */
export async function upstreamThemeTokenDefaults(
  root: string = REPO_ROOT,
): Promise<Readonly<Record<string, ThemeTokenDefault>>> {
  const texts: string[] = [];
  for (const file of THEME_STYLESHEETS) texts.push(await readFile(join(root, file), "utf8"));
  return parseThemeTokenDefaults(texts);
}

/** 生成物所在目录（`packages/zephyr/zephyr-ui/src/theme/`）。 */
export const GENERATED_DIR = join(REPO_ROOT, "packages/zephyr/zephyr-ui/src/theme");
