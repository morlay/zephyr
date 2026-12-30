// 判据：生成物（`tokens.generated.ts` 契约树 + 名字树、`theme-values.generated.ts` 值树）= 上游样式表的解析 / 渲染结果，
// 且语义树全量归类（478 个变量每个有且只有一个语义落点、四棵树同构、无撞键、值树是类型安全的引用）。
//
// 上游改了样式表而没重跑生成脚本，第一条就红（同 `just audit` 的「生成物与源一致」）。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  buildThemeTokenNamesTree,
  buildThemeTokenValues,
  GENERATED_PATH,
  GENERATED_VALUES_PATH,
  REPO_ROOT,
  renderThemeTokens,
  renderThemeValues,
  THEME_INHERITED_TOKENS,
  THEME_RUNTIME_DEFAULTS,
  THEME_TOKEN_SETS,
  themeTokenPathOf,
  upstreamThemeTokenDefaults,
  upstreamThemeTokenNames,
} from "../index.ts";

const generatedPath = join(REPO_ROOT, GENERATED_PATH);
const generatedValuesPath = join(REPO_ROOT, GENERATED_VALUES_PATH);

/** 语义树里所有 leaf 的 path（`.` 连接）。 */
function leafPathsOf(value: unknown, prefix: readonly string[] = []): string[] {
  if (typeof value !== "object" || value === null) return [prefix.join(".")];
  return Object.entries(value).flatMap(([key, child]) => leafPathsOf(child, [...prefix, key]));
}

/** 语义树里所有 leaf 的原始值（含 `null`）。 */
function leafValuesCollect(value: unknown): unknown[] {
  if (typeof value !== "object" || value === null) return [value];
  return Object.values(value).flatMap((child) => leafValuesCollect(child));
}

/** 是不是普通对象（语义树的组）。 */
function isGroup(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** 按语义 path 在一棵树里取 leaf 的值（取不到就是 undefined）。 */
function leafAt(tree: unknown, path: readonly string[]): unknown {
  let node: unknown = tree;
  for (const segment of path) {
    if (!isGroup(node)) return undefined;
    node = node[segment];
  }
  return node;
}

describe("theme token 生成物（zephyr-ui 的 tokens.generated.ts + theme-values.generated.ts）", () => {
  test("生成物 = 上游样式表的解析 / 渲染结果（改源后要重跑 CLI）", async () => {
    const names = await upstreamThemeTokenNames();
    const defaults = await upstreamThemeTokenDefaults();
    expect(await readFile(generatedPath, "utf8")).toBe(renderThemeTokens(names, defaults));
    expect(await readFile(generatedValuesPath, "utf8")).toBe(renderThemeValues(names, defaults));
  });

  test("契约树：变量名逐字对齐上游（`--dsw-*` 全部 + `--dsh-*` / `--ds-*`）", async () => {
    const names = await upstreamThemeTokenNames();
    expect(names.length).toBeGreaterThan(400);
    expect(names).toContain("--dsw-alias-bg-base");
    expect(names).toContain("--dsw-radius-md");
    expect(names).toContain("--dsh-hairline-width");
    expect(names).toContain("--ds-ease-in-out");
    // `--shiki-*` 不进契约（语法高亮自成一系）。
    expect(names.filter((name) => name.startsWith("--shiki-"))).toEqual([]);
  });

  test("默认值：浅 / 深两套与 `:root` 单值都解析到了（缺侧用另一侧补）", async () => {
    const defaults = await upstreamThemeTokenDefaults();
    expect(defaults["--dsw-alias-bg-base"]).toEqual({
      light: "var(--dsw-static-neutral-bluish-00)",
      dark: "var(--dsw-static-neutral-bluish-950)",
    });
    expect(defaults["--dsw-radius-md"]).toEqual({
      light: "calc(9px * var(--dsw-corner-radius-scale))",
      dark: "calc(9px * var(--dsw-corner-radius-scale))",
    });
    expect(defaults["--dsw-focus-ring-width"]).toEqual({ light: "2px", dark: "2px" });
    expect(Object.keys(defaults).length).toBeGreaterThan(400);
  });

  test("默认值表的键都在名字清单里；运行期写的变量没有静态默认值", async () => {
    const names = new Set(await upstreamThemeTokenNames());
    const defaults = await upstreamThemeTokenDefaults();
    const notInTree = Object.keys(defaults).filter((name) => !names.has(name));
    expect(notInTree).toEqual([]);
    const runtimeNames = [
      "--dsh-hairline-width",
      "--dsh-content-font-size",
      "--dsh-font-family-code",
    ];
    expect(runtimeNames.filter((name) => !names.has(name))).toEqual([]);
    expect(runtimeNames.filter((name) => defaults[name] !== undefined)).toEqual([]);
    // darwin 平台覆盖的变量（`html[data-platform='darwin'] body`）也不进默认值：无平台时无值。
    expect(defaults["--dsw-specific-sidebar-glass-fill"]).toBeUndefined();
  });

  test("无静态默认值的变量清单（运行期写入 / darwin 平台块）", async () => {
    const names = await upstreamThemeTokenNames();
    const defaults = await upstreamThemeTokenDefaults();
    const noDefault = names.filter((name) => defaults[name] === undefined).sort();
    // 上游新增一个没有静态默认值的变量时这里红：要么进 THEME_RUNTIME_DEFAULTS，要么确认写成 initial。
    expect(noDefault).toEqual(
      [
        "--dsh-code-font-size",
        "--dsh-content-font-size",
        "--dsh-font-family-code",
        "--dsh-font-family-terminal",
        "--dsh-font-family-text",
        "--dsh-hairline-width",
        "--dsh-terminal-font-size",
        "--dsw-specific-sidebar-glass-collapsed-fill",
        "--dsw-specific-sidebar-glass-collapsed-hover",
        "--dsw-specific-sidebar-glass-fill",
        "--dsw-specific-sidebar-glass-hover",
        "--dsw-specific-sidebar-tint",
        "--dsw-specific-sidebar-wash-bottom",
        "--dsw-specific-sidebar-wash-bottom-clear",
        "--dsw-specific-sidebar-wash-top",
        "--dsw-specific-sidebar-wash-top-clear",
      ].sort(),
    );
    // 运行期默认规则覆盖其中 6 个（字号 / 用户字体表：ThemePresenter 写在 body inline，inline 优先不遮蔽）+
    // 1 个由祖先 html inline 决定值的（`--dsh-hairline-width`：主题写 inherit，不遮蔽 html 的 DPR 值）；
    // 其余 9 个是 darwin 平台块专属，主题里写 initial。
    expect(Object.keys(THEME_RUNTIME_DEFAULTS).sort()).toEqual(
      [
        "--dsh-code-font-size",
        "--dsh-content-font-size",
        "--dsh-font-family-code",
        "--dsh-font-family-terminal",
        "--dsh-font-family-text",
        "--dsh-terminal-font-size",
      ].sort(),
    );
    expect([...THEME_INHERITED_TOKENS].sort()).toEqual(["--dsh-hairline-width"]);
  });

  test("语义归类：478 个变量每个有且只有一个语义落点（三套顶层、无撞键）", async () => {
    const names = await upstreamThemeTokenNames();
    const defaults = await upstreamThemeTokenDefaults();
    const sets = new Set(THEME_TOKEN_SETS.map((item) => item.set));
    const seen = new Map<string, string>();
    for (const name of names) {
      const path = themeTokenPathOf(name);
      expect(sets.has(path[0] ?? ""), `${name} 的顶层不是套名：${path.join(".")}`).toBe(true);
      const key = path.join(".");
      expect(seen.get(key), `${name} 与 ${seen.get(key) ?? ""} 都落到 ${key}`).toBeUndefined();
      seen.set(key, name);
    }
    expect(seen.size).toBe(names.length);
    // 建树不抛 = 没有 leaf / group 撞键；四棵树逐 path 同构。
    const nameTree = buildThemeTokenNamesTree(names);
    const light = buildThemeTokenValues(names, defaults, "light");
    const dark = buildThemeTokenValues(names, defaults, "dark");
    const paths = leafPathsOf(nameTree).sort();
    expect(paths).toEqual([...seen.keys()].sort());
    expect(leafPathsOf(light).sort()).toEqual(paths);
    expect(leafPathsOf(dark).sort()).toEqual(paths);
    // 契约树（名字树）的 leaf 全是上游 cssvar 名去掉 `--`（契约用它，不另外放一份占位树）。
    expect(leafValuesCollect(nameTree).every((value) => typeof value === "string")).toBe(true);
  });

  test("语义 path 抽样：三套的语义分组与 camelCase 叶", () => {
    const cases: readonly (readonly [string, string])[] = [
      // design（--dsw-*）：颜色三层 + 尺度 + 排版。
      ["--dsw-static-blue-500", "design.color.static.blue.500"],
      ["--dsw-static-neutral-bluish-00", "design.color.static.neutral.bluish-00"],
      ["--dsw-static-green-500-a08", "design.color.static.green.500-a08"],
      ["--dsw-alias-bg-base", "design.color.alias.bg.base"],
      ["--dsw-alias-border-l2", "design.color.alias.border.l2"],
      ["--dsw-alias-label-primary-hover", "design.color.alias.label.primaryHover"],
      ["--dsw-alias-link", "design.color.alias.link"],
      ["--dsw-specific-sidebar-fill", "design.color.specific.sidebar.fill"],
      [
        "--dsw-specific-sidebar-glass-collapsed-fill",
        "design.color.specific.sidebar.glassCollapsedFill",
      ],
      ["--dsw-specific-bubble", "design.color.specific.bubble.base"],
      ["--dsw-font-family-brand", "design.fontFamily.brand"],
      ["--dsw-font-s-strong-14", "design.typography.text.sStrong.shorthand"],
      [
        "--dsw-font-markdown-base-strong-italic-font-size",
        "design.typography.markdown.baseStrongItalic.fontSize",
      ],
      ["--dsw-radius-md", "design.radius.md"],
      ["--dsw-shadow-lv1-blur", "design.shadow.lv1Blur"],
      ["--dsw-elevation-stroke-color", "design.elevation.strokeColor"],
      ["--dsw-focus-ring-width", "design.focusRing.width"],
      ["--dsw-corner-radius-scale", "design.corner.radiusScale"],
      ["--dsw-gradient-onboarding-blue-stops", "design.gradient.onboarding.blueStops"],
      ["--dsw-linear-gradient-think", "design.gradient.linear.think"],
      ["--dsw-mask-blur", "design.mask.blur"],
      ["--dsw-menu-surface-fill", "design.menu.surfaceFill"],
      // host（--dsh-*）：字族 / 字号 / 增量 / 滚动条 / 发丝线。
      ["--dsh-font-family-code", "host.fontFamily.code"],
      ["--dsh-font-family-code-default", "host.fontFamily.codeDefault"],
      ["--dsh-font-family-terminal", "host.fontFamily.terminal"],
      ["--dsh-font-family-text", "host.fontFamily.text"],
      ["--dsh-font-family-text-default", "host.fontFamily.textDefault"],
      ["--dsh-content-font-size", "host.fontSize.content"],
      ["--dsh-content-font-size-secondary", "host.fontSize.contentSecondary"],
      ["--dsh-code-font-size", "host.fontSize.code"],
      ["--dsh-terminal-font-size", "host.fontSize.terminal"],
      ["--dsh-content-font-delta", "host.fontDelta.content"],
      ["--dsh-code-font-delta", "host.fontDelta.code"],
      ["--dsh-scrollbar-thumb-border", "host.scrollbar.thumbBorder"],
      ["--dsh-hairline-width", "host.hairline.width"],
      // base（--ds-*）：代码字族 / 缓动 / 过渡时长。
      ["--ds-font-family-code", "base.fontFamily.code"],
      ["--ds-ease-in-out", "base.ease.inOut"],
      ["--ds-transition-duration-fast", "base.transition.durationFast"],
    ];
    for (const [name, expected] of cases) {
      expect({ name, path: themeTokenPathOf(name).join(".") }).toEqual({ name, path: expected });
    }
    // 跨套同名概念不撞键：`--ds-font-family-code` 在 base、`--dsh-font-family-code` 在 host。
    expect(themeTokenPathOf("--ds-font-family-code").join(".")).not.toBe(
      themeTokenPathOf("--dsh-font-family-code").join("."),
    );
  });

  test("值树 leaf：默认值里的契约引用写成 `${vars.<语义 path>}`（类型安全），纯字面值保持字符串字面量", async () => {
    const names = await upstreamThemeTokenNames();
    const defaults = await upstreamThemeTokenDefaults();
    const light = buildThemeTokenValues(names, defaults, "light");
    const dark = buildThemeTokenValues(names, defaults, "dark");
    for (const name of names) {
      const path = themeTokenPathOf(name);
      const parsed = defaults[name];
      // 值树 leaf 的取值口径与 render.ts 的 rawValueOf 一致：静态默认 → inherit（祖先决定）→ 运行期默认 → initial。
      const runtimeOf = (token: string): string =>
        THEME_INHERITED_TOKENS.has(token)
          ? "inherit"
          : (THEME_RUNTIME_DEFAULTS[token] ?? "initial");
      const rawLight = parsed?.light ?? runtimeOf(name);
      const rawDark = parsed?.dark ?? runtimeOf(name);
      const lightLeaf = leafAt(light, path);
      const darkLeaf = leafAt(dark, path);
      expect({ name, type: typeof lightLeaf }).toEqual({ name, type: "string" });
      expect({ name, type: typeof darkLeaf }).toEqual({ name, type: "string" });
      for (const [raw, leaf] of [
        [rawLight, lightLeaf],
        [rawDark, darkLeaf],
      ] as const) {
        // 引用契约 token：`vars.<path>` 或模板字面量里嵌 `${vars.…}`（不是裸 var(--…) 字符串）；
        // 纯字面值保持字符串字面量。
        const text = String(leaf);
        const shapeOk = raw.includes("var(")
          ? /^(?:vars\.|`.*\$\{vars\.)/u.test(text)
          : text === JSON.stringify(raw);
        expect({ name, leaf: text, shapeOk }).toMatchObject({ name, shapeOk: true });
      }
    }
    // 抽样：alias 消费 static 色阶 → 表达式引用。
    expect(leafAt(light, ["design", "color", "alias", "appearance", "selectedBorder"])).toBe(
      'vars.design.color.static.neutral["bluish-700"]',
    );
    // 跨套引用：base 的代码字族引用 host 的字族（三套在同一棵树上，引用走语义 path）。
    expect(leafAt(light, ["design", "fontFamily", "base"])).toBe(
      "`${vars.host.fontFamily.text}, ${vars.host.fontFamily.textDefault}`",
    );
    // 运行期由祖先 html inline 决定值的线宽：浅 / 深都写 inherit（不遮蔽 DPR 值）；其余运行期变量留上游默认。
    expect(leafAt(light, ["host", "hairline", "width"])).toBe('"inherit"');
    expect(leafAt(dark, ["host", "hairline", "width"])).toBe('"inherit"');
    expect(leafAt(light, ["host", "fontSize", "content"])).toBe('"14px"');
  });

  test("名字树：leaf = 上游 cssvar 名去掉 `--`，前缀与所在套对齐（前缀不成为语义层）", async () => {
    const names = await upstreamThemeTokenNames();
    const nameTree = buildThemeTokenNamesTree(names);
    const prefixOfSet = new Map(THEME_TOKEN_SETS.map((item) => [item.set, item.prefix]));
    for (const name of names) {
      const path = themeTokenPathOf(name);
      const cssVarName = leafAt(nameTree, path);
      expect({ name, cssVarName }).toEqual({ name, cssVarName: name.slice(2) });
      expect({
        name,
        aligned: String(cssVarName).startsWith(`${prefixOfSet.get(path[0] ?? "") ?? "?"}-`),
      }).toEqual({
        name,
        aligned: true,
      });
    }
  });

  test("生成物只出同构的树（不拍平成 path → value 表），值树里没有裸 `var(--…)` 字符串", async () => {
    const generated = await readFile(generatedPath, "utf8");
    expect(generated).toContain("export const THEME_TOKEN_NAMES = {");
    expect(generated).not.toContain("THEME_TOKEN_TREE");
    expect(generated).not.toContain("THEME_TOKEN_VARS");
    expect(generated).not.toContain("THEME_TOKEN_DEFAULTS");
    const values = await readFile(generatedValuesPath, "utf8");
    expect(values).toContain("export const THEME_VALUES = {");
    // 契约 token 的引用都是 `${vars.…}`：值树里不许出现字符串字面量形式的裸 var(--dsw-…)。
    expect(values).not.toMatch(/["'`]var\(--(?:dsw|dsh|ds)-/u);
    expect(values).toContain('vars.design.color.static.neutral["bluish-700"]');
    // 丢 fallback 的清单在注释里（可追溯）。
    expect(values).toContain("丢弃了 fallback 的 token（共");
    // 语义树里不出现前缀层（顶层是套名 design / host / base）。
    const names = await upstreamThemeTokenNames();
    expect(Object.keys(buildThemeTokenNamesTree(names))).toEqual(["design", "host", "base"]);
  });

  test("值图有环就抛（循环变量会让整批 token 变无效）", () => {
    const names = ["--dsw-static-blue-500", "--dsw-alias-bg-base"];
    const defaults = {
      "--dsw-static-blue-500": {
        light: "var(--dsw-alias-bg-base)",
        dark: "var(--dsw-alias-bg-base)",
      },
      "--dsw-alias-bg-base": {
        light: "var(--dsw-static-blue-500)",
        dark: "var(--dsw-static-blue-500)",
      },
    };
    expect(() => renderThemeValues(names, defaults)).toThrow(/循环依赖/u);
  });
});
