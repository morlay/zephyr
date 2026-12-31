// 判据：our design system（手写在 `src/theme/` 的契约、按域的值、目录与默认值查询口）的命名 / 值 / 结构。
//
// 设计源都在 `src/theme/`：契约树 `tokens.ts`、色阶分 light/dark 两套值（`values/color-scale.ts`）、语义与尺度域
// 单值（`values/*.ts`）、产出 `theme.css.ts`；**没有生成物**（没有 `*.generated.ts`、没有 `@generated`）。
// 上游 `--dsw-*` 的运行时映射 / 复写是后续阶段（这里不做）；配色参考上游关键色（来源记录在 `values/color-scale.ts`
// 的注释里），**不逐条对齐上游 token** —— 语义以我们自己的 design system 为准。
import { readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { THEME_TOKENS, tokenDefaultOf } from "../defaults.ts";
import { THEME_TOKEN_NAMES, vars } from "../tokens.ts";
import { colorSemanticValues, colorScaleValues, themeValuesOf } from "../values/index.ts";

/** 契约对象里所有 leaf（`var(--…)` 字符串）。 */
function leavesOf(value: unknown): readonly string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap((child) => leavesOf(child));
}

/** 一棵树里所有 leaf 的 path（`.` 连接）。 */
function leafPathsOf(value: unknown, prefix: readonly string[] = []): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [prefix.join(".")];
  }
  return Object.entries(value).flatMap(([key, child]) => leafPathsOf(child, [...prefix, key]));
}

/** 一棵树里所有 leaf 的 `[path, 值]`。 */
function leafEntriesOf(
  value: unknown,
  prefix: readonly string[] = [],
): (readonly [string, string])[] {
  if (typeof value === "string") return [[prefix.join("."), value] as const];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => leafEntriesOf(child, [...prefix, key]));
}

/** 一棵树里所有 leaf 的值。 */
function leafValuesOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap((child) => leafValuesOf(child));
}

/** `src/theme` 下的全部 `.ts` 源码（判据扫描用：手写设计源里不许出现生成物与上游复写）。 */
async function themeSources(dir: URL): Promise<readonly (readonly [string, string])[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: (readonly [string, string])[] = [];
  for (const entry of entries) {
    if (entry.name === "__tests__") continue;
    const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
    if (entry.isDirectory()) {
      out.push(...(await themeSources(child)));
      continue;
    }
    if (!entry.name.endsWith(".ts")) continue;
    out.push([entry.name, await readFile(child, "utf8")] as const);
  }
  return out;
}

/** 语义颜色的属性 → 受控的语义名 / 角色词表（token 名只能由词表里的词拼出）。 */
const SEMANTIC_VOCABULARY: Readonly<Record<string, readonly string[]>> = {
  background: [
    "base",
    "subtle",
    "surface",
    "raised",
    "sunken",
    "overlay",
    "selection",
    "skeleton",
    "disabled",
    "neutral.default",
    "neutral.hover",
    "neutral.active",
    "neutral.subtle",
    "primary.default",
    "primary.hover",
    "primary.active",
    "accent.default",
    "accent.hover",
    "accent.active",
    "accent.subtle",
    "danger.default",
    "danger.hover",
    "danger.active",
    "danger.subtle",
    "warning.default",
    "warning.subtle",
    "success.default",
    "success.subtle",
    "info.default",
    "info.subtle",
  ],
  content: [
    "primary",
    "secondary",
    "tertiary",
    "disabled",
    "inverse",
    "link",
    "linkHover",
    "accent",
    "danger",
    "warning",
    "success",
    "info",
    "onPrimary",
    "onAccent",
    "onDanger",
    "onWarning",
    "onSuccess",
    "onInfo",
  ],
  border: [
    "subtle",
    "default",
    "strong",
    "focus",
    "disabled",
    "accent",
    "danger",
    "warning",
    "success",
    "info",
  ],
};

/** 禁词：上游词 / 实现词 / 位置编号（不许出现在我们自己的 token 名里）。 */
const FORBIDDEN_SEGMENTS = [
  "darkmode",
  "thin",
  "inverted",
  "lv2",
  "lv1",
  "delete",
  "dsw",
  "dsh",
  "palette",
  "bluish",
  "deepseek",
  "deepDiving",
  "layer1",
  "layer2",
  "layer3",
  "mask1",
] as const;

/** 色系名（只允许出现在 `color.scale` 下；`accent` 也是语义名，单独判）。 */
const SCALE_FAMILIES = ["gray", "accent", "red", "amber", "green", "violet"] as const;

/** 只属于色阶的色系名（不是语义词，scale 之外一律不许出现）。 */
const SCALE_ONLY_FAMILIES = ["gray", "red", "amber", "green", "violet"] as const;

describe("our design system 的契约（我们自己的 design system）", () => {
  test("vars.<our path> = var(--zui-<path kebab>)（our 命名；不出现上游名）", () => {
    const leaves = leavesOf(vars);
    expect(leaves.length).toBe(193);
    for (const leaf of leaves) {
      expect(leaf).toMatch(/^var\(--zui-[a-z0-9-]+\)$/u);
    }
    // 色阶（6 色系 × 12 步）。
    expect(vars.color.scale.gray["1"]).toBe("var(--zui-color-scale-gray-1)");
    expect(vars.color.scale.gray["12"]).toBe("var(--zui-color-scale-gray-12)");
    expect(vars.color.scale.accent["9"]).toBe("var(--zui-color-scale-accent-9)");
    expect(vars.color.scale.accent["12"]).toBe("var(--zui-color-scale-accent-12)");
    expect(vars.color.scale.violet["9"]).toBe("var(--zui-color-scale-violet-9)");
    // 语义颜色：属性 → 语义 → 角色（中性省略语义、无歧义处省略角色）。
    expect(vars.color.semantic.background.base).toBe("var(--zui-color-semantic-background-base)");
    expect(vars.color.semantic.background.neutral.hover).toBe(
      "var(--zui-color-semantic-background-neutral-hover)",
    );
    expect(vars.color.semantic.content.onAccent).toBe(
      "var(--zui-color-semantic-content-on-accent)",
    );
    expect(vars.color.semantic.background.primary.default).toBe(
      "var(--zui-color-semantic-background-primary-default)",
    );
    expect(vars.color.semantic.content.onPrimary).toBe(
      "var(--zui-color-semantic-content-on-primary)",
    );
    expect(vars.color.semantic.border.default).toBe("var(--zui-color-semantic-border-default)");
    // 排版 / 间距 / 圆角 / 阴影 / 动效 / 焦点环 / 透明度 / 层叠档。
    expect(vars.typography.fontFamily.sans).toBe("var(--zui-typography-font-family-sans)");
    expect(vars.typography.fontSize["3xl"]).toBe("var(--zui-typography-font-size-3xl)");
    expect(vars.typography.lineHeight.xl).toBe("var(--zui-typography-line-height-xl)");
    expect(vars.typography.fontWeight.semibold).toBe("var(--zui-typography-font-weight-semibold)");
    expect(vars.typography.letterSpacing.tight).toBe("var(--zui-typography-letter-spacing-tight)");
    expect(vars.space["12"]).toBe("var(--zui-space-12)");
    expect(vars.radius.full).toBe("var(--zui-radius-full)");
    expect(vars.shadow.md).toBe("var(--zui-shadow-md)");
    expect(vars.motion.duration.normal).toBe("var(--zui-motion-duration-normal)");
    expect(vars.motion.ease.standard).toBe("var(--zui-motion-ease-standard)");
    expect(vars.focusRing.color).toBe("var(--zui-focus-ring-color)");
    expect(vars.opacity.stateHover).toBe("var(--zui-opacity-state-hover)");
    expect(vars.zIndex.toast).toBe("var(--zui-z-index-toast)");
  });

  test("契约树 / 浅色值树 / 深色值树逐 path 同构（193 个 leaf，无缺无多）", () => {
    const light = leafPathsOf(themeValuesOf("light")).sort();
    expect(light.length).toBe(193);
    expect(leafPathsOf(themeValuesOf("dark")).sort()).toEqual(light);
    expect(leafPathsOf(THEME_TOKEN_NAMES).sort()).toEqual(light);
  });

  test("契约树的 leaf 就是 our 变量名（zui-…）：与 vars 里的变量名一一对应、唯一", () => {
    const names = leafValuesOf(THEME_TOKEN_NAMES)
      .map((name) => `--${name}`)
      .sort();
    const fromVars = leavesOf(vars)
      .map((leaf) => leaf.slice("var(".length, -1))
      .sort();
    expect(fromVars).toEqual(names);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((name) => name.startsWith("--zui-"))).toBe(true);
  });

  test("命名在受控词表内：semantic 的每个 path 都在词表里，禁词不出现，色系名只在 color.scale", () => {
    const semanticPaths = leafPathsOf(themeValuesOf("light").color.semantic);
    expect(semanticPaths.length).toBe(58);
    for (const path of semanticPaths) {
      const [property, ...rest] = path.split(".");
      const vocabulary = SEMANTIC_VOCABULARY[property ?? ""];
      expect(vocabulary, `未登记的属性 ${property}`).toBeDefined();
      expect(vocabulary?.includes(rest.join(".")), `${path} 不在词表里`).toBe(true);
    }
    for (const path of leafPathsOf(THEME_TOKEN_NAMES)) {
      const segments = path.split(".");
      for (const segment of segments) {
        for (const forbidden of FORBIDDEN_SEGMENTS) {
          expect(
            segment.toLowerCase().includes(forbidden.toLowerCase()),
            `${path} 含禁词 ${forbidden}`,
          ).toBe(false);
        }
      }
      const isScale = segments[0] === "color" && segments[1] === "scale";
      if (!isScale) {
        for (const family of SCALE_ONLY_FAMILIES) {
          expect(segments.includes(family), `${path} 在 scale 之外用了色系名 ${family}`).toBe(
            false,
          );
        }
        // `accent` 作为语义名只允许出现在 `color.semantic.*` 里（尺度域里不许出现色系名）。
        if (segments[1] !== "semantic") {
          expect(segments.includes("accent"), `${path} 在尺度域里用了色系名 accent`).toBe(false);
        }
      }
    }
  });

  test("色阶是 6 色系 × 12 步：light / dark 的 key 一一对应、1..12 完整（不稀疏）", () => {
    const families = Object.keys(colorScaleValues.light).sort();
    expect(families).toEqual([...SCALE_FAMILIES].sort());
    expect(Object.keys(colorScaleValues.dark).sort()).toEqual(families);
    const steps = Array.from({ length: 12 }, (_, index) => String(index + 1)).sort();
    for (const family of SCALE_FAMILIES) {
      expect(Object.keys(colorScaleValues.light[family]).sort(), family).toEqual(steps);
      expect(Object.keys(colorScaleValues.dark[family]).sort(), family).toEqual(steps);
    }
  });

  test("语义与尺度域是单值：light / dark 两套值**只有 color.scale 不同**", () => {
    const light = leafEntriesOf(themeValuesOf("light"));
    const dark = new Map(leafEntriesOf(themeValuesOf("dark")));
    const differing = light
      .filter(([path, value]) => dark.get(path) !== value)
      .map(([path]) => path);
    expect(differing.length).toBeGreaterThan(0);
    expect(differing.every((path) => path.startsWith("color.scale."))).toBe(true);
    // 类型层也没有 sides：语义颜色就是一个对象（不是 { light, dark }）。
    expect(themeValuesOf("light").color.semantic).toBe(themeValuesOf("dark").color.semantic);
    expect(themeValuesOf("light").color.semantic).toBe(colorSemanticValues);
    expect(Object.keys(colorSemanticValues)).not.toContain("light");
    expect(Object.keys(colorSemanticValues)).not.toContain("dark");
  });

  test("语义颜色值：不写裸 hex / 裸 rgb，只引用色阶或遮罩 / on-* 的字面量例外", () => {
    const allowedLiterals: Readonly<Record<string, string>> = {
      // 遮罩：两模式同值，alpha 字面量。
      "background.overlay": "rgba(0, 0, 0, 0.48)",
    };
    for (const [path, value] of leafEntriesOf(colorSemanticValues)) {
      if (path in allowedLiterals) {
        expect(value, path).toBe(allowedLiterals[path]);
        continue;
      }
      // `white`：on-* 前景与反色文字（M3 口径的白）。
      if (value === "white") continue;
      expect(value, `${path} 写了裸 hex`).not.toMatch(/#[0-9a-fA-F]{3,8}/u);
      expect(value, `${path} 写了裸 rgb`).not.toMatch(/^rgba?\(/u);
      expect(value, `${path} 没有引用色阶`).toMatch(/var\(--zui-color-scale-[a-z]+-\d+\)/u);
      for (const matched of value.matchAll(/var\(\s*(--[a-z0-9-]+)/gu)) {
        expect(matched[1], `${path} 引了非色阶 token`).toMatch(/^--zui-color-scale-[a-z]+-\d+$/u);
      }
    }
  });

  test("值树 leaf 都是非空字符串，引用只走 our token（var(--zui-*)）", () => {
    for (const mode of ["light", "dark"] as const) {
      for (const value of leafValuesOf(themeValuesOf(mode))) {
        expect(typeof value).toBe("string");
        expect(value).not.toBe("");
        for (const matched of value.matchAll(/var\(\s*(--[a-z0-9-]+)/gu)) {
          expect(matched[1]).toMatch(/^--zui-[a-z0-9-]+$/u);
        }
      }
    }
    // 语义值引用色阶的写法是模板串（类型安全）；焦点环颜色引用语义边框。
    expect(themeValuesOf("light").color.semantic.background.base).toBe(vars.color.scale.gray["1"]);
    // 主色语义就是 gray.12 的两侧（浅黑 / 深白）；主色上的前景是 gray.1。
    expect(themeValuesOf("light").color.semantic.background.primary.default).toBe(
      vars.color.scale.gray["12"],
    );
    expect(themeValuesOf("light").color.semantic.background.primary.hover).toBe(
      `color-mix(in srgb, ${vars.color.scale.gray["12"]} 82%, ${vars.color.scale.gray["1"]})`,
    );
    expect(themeValuesOf("light").color.semantic.content.onPrimary).toBe(
      vars.color.scale.gray["1"],
    );
    expect(themeValuesOf("light").focusRing.color).toBe(vars.color.semantic.border.focus);
    expect(themeValuesOf("light").color.semantic.background.selection).toBe(
      `color-mix(in srgb, ${vars.color.scale.accent["9"]} 40%, transparent)`,
    );
    // 尺度域的字面值。
    expect(themeValuesOf("light").typography.fontFamily.sans).toContain("-apple-system");
    expect(themeValuesOf("light").typography.fontFamily.mono).toContain("'SF Mono'");
    expect(themeValuesOf("light").space["2"]).toBe("8px");
    expect(themeValuesOf("light").radius.md).toBe("9px");
    expect(themeValuesOf("light").motion.ease.standard).toBe("cubic-bezier(0.4, 0, 0.2, 1)");
    expect(themeValuesOf("light").zIndex.modal).toBe("1300");
  });

  test("手写设计源里没有生成物、没有上游复写（上游映射是后续阶段）", async () => {
    const sources = await themeSources(new URL("../", import.meta.url));
    const files = sources.map(([name]) => name);
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter((name) => name.includes("generated"))).toEqual([]);
    for (const [name, text] of sources) {
      // 手写设计源不出现上游变量引用（`--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*`）与生成标记。
      expect(text, name).not.toContain("var(--dsw-");
      expect(text, name).not.toContain("var(--dsh-");
      expect(text, name).not.toContain("var(--ds-");
      expect(text, name).not.toMatch(/var\(--ui-(?!con)/u);
      expect(text, name).not.toContain("@generated");
      expect(text, name).not.toContain("THEME_COMPAT");
    }
  });

  test("token 目录（THEME_TOKENS）：按语义顺序列出、带浅 / 深默认值（语义颜色展开到该配色的实际色值）", () => {
    expect(THEME_TOKENS.length).toBe(193);
    expect(THEME_TOKENS.map((token) => token.name)).toEqual(
      leafValuesOf(THEME_TOKEN_NAMES).map((name) => `--${name}`),
    );
    const groups = new Map<string, number>();
    for (const token of THEME_TOKENS) {
      groups.set(token.group, (groups.get(token.group) ?? 0) + 1);
    }
    expect(Object.fromEntries(groups)).toEqual({
      color: 130,
      typography: 22,
      space: 12,
      radius: 6,
      shadow: 5,
      motion: 6,
      focusRing: 3,
      opacity: 3,
      zIndex: 6,
    });
    // 抽样：路径 / 分组 / 类型 / 默认值（浅 / 深）。
    const base = THEME_TOKENS.find(
      (token) => token.name === "--zui-color-semantic-background-base",
    );
    expect(base).toEqual({
      name: "--zui-color-semantic-background-base",
      path: "color.semantic.background.base",
      group: "color",
      type: "color",
      default: { light: "#ffffff", dark: "#151517" },
    });
    const accentText = THEME_TOKENS.find(
      (token) => token.name === "--zui-color-semantic-content-accent",
    );
    expect(accentText?.default).toEqual({ light: "#3566d6", dark: "#b7c8fe" });
    // 主色 = 中性黑 / 白对偶（gray.12 两侧），不是 accent（business 蓝）。
    expect(tokenDefaultOf("--zui-color-semantic-background-primary-default")).toBe("#0f1115");
    expect(tokenDefaultOf("--zui-color-semantic-background-primary-default", "dark")).toBe(
      "#f9fafb",
    );
    expect(tokenDefaultOf("--zui-color-semantic-content-on-primary")).toBe("#ffffff");
    expect(tokenDefaultOf("--zui-color-semantic-content-on-primary", "dark")).toBe("#151517");
    const scale = THEME_TOKENS.find((token) => token.name === "--zui-color-scale-gray-12");
    expect(scale?.default).toEqual({ light: "#0f1115", dark: "#f9fafb" });
    const focusRing = THEME_TOKENS.find((token) => token.name === "--zui-focus-ring-color");
    expect(focusRing?.default).toEqual({ light: "#3964fe", dark: "#5686fe" });
    expect(focusRing?.type).toBe("color");
    // 类型判定。
    const typeOf = (name: string): string | undefined =>
      THEME_TOKENS.find((token) => token.name === name)?.type;
    expect(typeOf("--zui-space-2")).toBe("dimension");
    expect(typeOf("--zui-radius-md")).toBe("dimension");
    expect(typeOf("--zui-shadow-md")).toBe("shadow");
    expect(typeOf("--zui-motion-duration-fast")).toBe("duration");
    expect(typeOf("--zui-motion-ease-standard")).toBe("easing");
    expect(typeOf("--zui-opacity-disabled")).toBe("number");
    expect(typeOf("--zui-z-index-modal")).toBe("number");
    expect(typeOf("--zui-typography-font-weight-bold")).toBe("number");
    expect(typeOf("--zui-typography-font-family-sans")).toBe("fontFamily");
    expect(typeOf("--zui-typography-font-size-lg")).toBe("dimension");
    // 默认值查询口：按配色解析（语义颜色展开到 scale 的实际值）。
    expect(tokenDefaultOf("--zui-color-semantic-background-base")).toBe("#ffffff");
    expect(tokenDefaultOf("--zui-color-semantic-background-base", "dark")).toBe("#151517");
    expect(tokenDefaultOf("--zui-color-semantic-border-focus", "dark")).toBe("#5686fe");
    expect(tokenDefaultOf("--zui-space-2")).toBe("8px");
    expect(tokenDefaultOf("--zui-space-2", "dark")).toBe("8px");
    expect(tokenDefaultOf("--zui-shadow-md", "dark")).toContain("rgba(0, 0, 0, 0.02)");
    expect(tokenDefaultOf("--zui-没这个 token")).toBeUndefined();
    // 每个 token 都有默认值（没有 inherit / initial 这类非默认值）。
    expect(THEME_TOKENS.filter((token) => token.default === undefined)).toEqual([]);
  });
});
/** 递归收集一个目录下的 `*.css.ts`（判据扫描用）。 */
async function vanillaCssFiles(dir: URL): Promise<readonly URL[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: URL[] = [];
  for (const entry of entries) {
    const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
    if (entry.isDirectory()) out.push(...(await vanillaCssFiles(child)));
    else if (entry.name.endsWith(".css.ts")) out.push(child);
  }
  return out;
}

/** 去掉注释（判据只看代码：注释里写变量名的通配形态不算引用）。 */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//gu, " ").replace(/\/\/.*$/gmu, " ");
}

describe("样式表的 our 变量名：每个 --zui-* 都在主题契约里，且没有 --dsw-*", () => {
  test("本包 *.css.ts（含 ui 面用字符串写变量名的那几个）没有拼错的 --zui-*、也没有上游 --dsw-*", async () => {
    // 面矩阵：`src/ui` 只能引 `/contract` 与 `/endpoint`（引 `src/theme` 是 ui → root 违规），
    // 所以 ui 面的样式表用 `var(--zui-*)` 字符串而不是 `vars.*` 对象 —— 名字对不对由这一条判。
    const known = new Set(leavesOf(THEME_TOKEN_NAMES).map((name) => `--${name}`));
    expect(known.size).toBeGreaterThan(180);
    const files = await vanillaCssFiles(new URL("../../", import.meta.url));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = withoutComments(await readFile(file, "utf8"));
      for (const matched of text.matchAll(/--zui-[a-z0-9-]+[a-z0-9]/gu)) {
        expect(known.has(matched[0]), `${file.pathname} 的 ${matched[0]} 不在主题契约里`).toBe(
          true,
        );
      }
      // 上游 token 只许换成 our semantic：任何 `--dsw-*` 出现（键名 / 值 / 字符串）都红。
      expect(text.includes("--dsw-"), `${file.pathname} 出现了 --dsw-*`).toBe(false);
    }
  });
});
