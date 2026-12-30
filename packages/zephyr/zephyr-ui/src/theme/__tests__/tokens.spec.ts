// 判据：主题契约与默认值查询口的**行为**（`vars.<语义 path>` 逐字对齐上游 cssvar、三棵树同构、值树类型安全）。
// 生成物与上游源的一致性在 `devpackages/theme-generator/src/__tests__/theme-tokens.spec.ts` 与
// `just audit` 的「生成物与源一致」——那边有上游样式表的解析器，本包只留生成物（不读上游源）。
import { readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { tokenDefaultOf, THEME_TOKEN_DEFAULTS } from "../defaults.ts";
import { THEME_TOKEN_NAMES } from "../tokens.generated.ts";
import { THEME_VALUES } from "../theme-values.generated.ts";
import { vars } from "../tokens.ts";

/** 契约对象里所有 leaf（`var(--…)` 字符串）。 */
function leavesOf(value: unknown): readonly string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap((child) => leavesOf(child));
}

/** 一棵语义树里所有 leaf 的 path（`.` 连接）。 */
function leafPathsOf(value: unknown, prefix: readonly string[] = []): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [prefix.join(".")];
  }
  return Object.entries(value).flatMap(([key, child]) => leafPathsOf(child, [...prefix, key]));
}

/** 一棵语义树里所有 leaf 的值（按 path 顺序）。 */
function leafValuesOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap((child) => leafValuesOf(child));
}

describe("主题契约（三套语义树：design / host / base）", () => {
  test("vars.<语义 path> 就是 var(--<上游变量名>)，逐字一致（不是 hash 名、不被 camelCase 改写）", () => {
    const leaves = leavesOf(vars);
    expect(leaves.length).toBeGreaterThan(400);
    for (const leaf of leaves) {
      expect(leaf).toMatch(/^var\(--(?:dsw|dsh|ds)-[a-z0-9-]+\)$/u);
    }
    // design：颜色三层 + 尺度（与上游 --dsw-* 对齐）。
    expect(vars.design.color.alias.bg.base).toBe("var(--dsw-alias-bg-base)");
    expect(vars.design.color.alias.border.l2).toBe("var(--dsw-alias-border-l2)");
    expect(vars.design.color.static.blue["500"]).toBe("var(--dsw-static-blue-500)");
    expect(vars.design.color.static.neutral["bluish-00"]).toBe(
      "var(--dsw-static-neutral-bluish-00)",
    );
    expect(vars.design.color.specific.sidebar.fill).toBe("var(--dsw-specific-sidebar-fill)");
    expect(vars.design.radius.md).toBe("var(--dsw-radius-md)");
    expect(vars.design.focusRing.width).toBe("var(--dsw-focus-ring-width)");
    expect(vars.design.fontFamily.brand).toBe("var(--dsw-font-family-brand)");
    // host：字族 / 字号 / 滚动条 / 发丝线（与上游 --dsh-* 对齐；用户的例子是 fontFamily.codeDefault）。
    expect(vars.host.fontFamily.codeDefault).toBe("var(--dsh-font-family-code-default)");
    expect(vars.host.fontFamily.text).toBe("var(--dsh-font-family-text)");
    expect(vars.host.fontSize.content).toBe("var(--dsh-content-font-size)");
    expect(vars.host.scrollbar.thumb).toBe("var(--dsh-scrollbar-thumb)");
    expect(vars.host.hairline.width).toBe("var(--dsh-hairline-width)");
    // base：动效与代码字族（与上游 --ds-* 对齐；与 host 的 code 字族不撞键）。
    expect(vars.base.ease.inOut).toBe("var(--ds-ease-in-out)");
    expect(vars.base.transition.durationFast).toBe("var(--ds-transition-duration-fast)");
    expect(vars.base.fontFamily.code).toBe("var(--ds-font-family-code)");
  });

  test("契约树（名字树）/ 浅色值树 / 深色值树逐 path 同构", () => {
    const light = leafPathsOf(THEME_VALUES.light).sort();
    expect(light.length).toBeGreaterThan(400);
    expect(leafPathsOf(THEME_VALUES.dark).sort()).toEqual(light);
    expect(leafPathsOf(THEME_TOKEN_NAMES).sort()).toEqual(light);
  });

  test("契约树的 leaf 就是上游 cssvar 名（去掉 `--`），与 vars 里的变量名一一对应", () => {
    // 契约树（THEME_TOKEN_NAMES）的 leaf 是变量名，不是占位：`createGlobalThemeContract` 直接吃它。
    expect(leafValuesOf(THEME_TOKEN_NAMES).length).toBeGreaterThan(400);
    const names = leafValuesOf(THEME_TOKEN_NAMES)
      .map((name) => `--${name}`)
      .sort();
    const fromVars = leavesOf(vars)
      .map((leaf) => leaf.slice("var(".length, -1))
      .sort();
    expect(fromVars).toEqual(names);
  });

  test("值树的 leaf 是默认值表达式：引用契约 token 走 vars（类型安全），纯字面值保持字符串", () => {
    // 单引用：alias 消费 static 色阶 → 就是 vars 的那个引用（语义树改名 / 删键时这里编译红）。
    expect(THEME_VALUES.light.design.color.alias.appearance.selectedBorder).toBe(
      vars.design.color.static.neutral["bluish-700"],
    );
    expect(THEME_VALUES.dark.design.color.alias.appearance.selectedBorder).toBe(
      vars.design.color.static.neutral["bluish-500"],
    );
    expect(THEME_VALUES.light.design.color.alias.bg.base).toBe(
      vars.design.color.static.neutral["bluish-00"],
    );
    expect(THEME_VALUES.dark.design.color.alias.bg.base).toBe(
      vars.design.color.static.neutral["bluish-950"],
    );
    // 复合表达式：模板字符串里嵌引用（calc 里的圆角缩放、font 简写里的字族）。
    expect(THEME_VALUES.light.design.radius.md).toBe(
      `calc(9px * ${vars.design.corner.radiusScale})`,
    );
    expect(THEME_VALUES.light.design.fontFamily.base).toBe(
      `${vars.host.fontFamily.text}, ${vars.host.fontFamily.textDefault}`,
    );
    // 纯字面值保持字符串：rgb(...) / initial / 运行期默认 / inherit（由祖先 html inline 决定值）。
    expect(THEME_VALUES.light.design.color.static.amber["100"]).toBe("rgb(254, 245, 231)");
    expect(THEME_VALUES.light.host.hairline.width).toBe("inherit");
    expect(THEME_VALUES.dark.host.hairline.width).toBe("inherit");
    expect(THEME_VALUES.light.host.fontSize.content).toBe("14px");
    // darwin 平台块专属的 sidebar 玻璃材质：非 darwin 无值 → initial。
    expect(THEME_VALUES.light.design.color.specific.sidebar.glassFill).toBe("initial");
    // 值树里的每个 leaf 都是字符串（喂 createGlobalTheme 的 values）。
    for (const value of [...leafValuesOf(THEME_VALUES.light), ...leafValuesOf(THEME_VALUES.dark)]) {
      expect(typeof value).toBe("string");
      expect(value).not.toBe("");
    }
  });

  test("值树生成物里没有对契约 token 的裸 `var(--…)` 字符串（引用都是 vars）", async () => {
    const values = await readFile(new URL("../theme-values.generated.ts", import.meta.url), "utf8");
    // 字符串字面量 / 模板里的裸 var(--dsw-…) 一律不该出现（契约 token 的引用都是 ${vars.…}）。
    expect(values).not.toMatch(/["'`]var\(--(?:dsw|dsh|ds)-/u);
    // 表达式引用（${vars.…}）真的生成了。
    expect(values).toContain('vars.design.color.static.neutral["bluish-700"]');
  });

  test("默认值查询口（运行期从三棵树派生）：按上游 cssvar 名查浅 / 深", () => {
    expect(THEME_TOKEN_DEFAULTS["--dsw-alias-bg-base"]).toEqual({
      light: "var(--dsw-static-neutral-bluish-00)",
      dark: "var(--dsw-static-neutral-bluish-950)",
    });
    expect(tokenDefaultOf("--dsw-radius-md")).toEqual({
      light: "calc(9px * var(--dsw-corner-radius-scale))",
      dark: "calc(9px * var(--dsw-corner-radius-scale))",
    });
    expect(tokenDefaultOf("--dsh-font-family-code-default")?.light).toContain("SF Mono");
    expect(tokenDefaultOf("--没这个 token")).toBeUndefined();
    // `--dsh-hairline-width` 的 leaf 是 `inherit`：主题不决定值（上游按 DPR 写在 html inline），查询口不给默认值。
    expect(tokenDefaultOf("--dsh-hairline-width")).toBeUndefined();
    // 其余每个 leaf 都能按 cssvar 名查到默认值（theming 面板按 `exportInspectTokens().name` 查）。
    expect(Object.keys(THEME_TOKEN_DEFAULTS).sort()).toEqual(
      leafValuesOf(THEME_TOKEN_NAMES)
        .map((name) => `--${name}`)
        .filter((name) => name !== "--dsh-hairline-width")
        .sort(),
    );
  });
});
