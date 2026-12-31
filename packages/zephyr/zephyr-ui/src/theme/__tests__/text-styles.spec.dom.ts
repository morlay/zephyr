// 判据：`textStyle`（排版 role 类名）产出正常 —— 八个 role 都有类名，且样式由 `vars.typography.*` 的 `var(--zui-*)` 组成。
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { textStyle } from "../text-styles.css.ts";

/** 注入到 head 的样式文本（全部）。 */
function injectedCss(): string {
  return [...document.head.querySelectorAll("style[data-plugin-css]")]
    .map((tag) => tag.textContent ?? "")
    .join("\n");
}

/** 取某个类名的规则块正文。 */
function ruleOf(css: string, className: string): string {
  const blocks = [...css.matchAll(new RegExp(`\\.${className}\\s*\\{([^}]*)\\}`, "gu"))].map(
    (matched) => matched[1] ?? "",
  );
  expect(blocks.length, `样式里没有 .${className} 的规则块`).toBeGreaterThan(0);
  return blocks.join("\n");
}

describe("排版 role（textStyle）", () => {
  test("八个 role 都有非空类名、互不相同", () => {
    const names = Object.keys(textStyle);
    expect(names.sort()).toEqual(
      ["body", "caption", "code", "heading1", "heading2", "heading3", "label", "title"].sort(),
    );
    const classNames = Object.values(textStyle);
    expect(classNames.every((name) => typeof name === "string" && name !== "")).toBe(true);
    expect(new Set(classNames).size).toBe(classNames.length);
  });

  test("样式由 vars.typography.* 的 var(--zui-*) 组成（不是字面量）", () => {
    const css = injectedCss();
    const heading1 = ruleOf(css, textStyle.heading1);
    expect(heading1).toContain("font-family: var(--zui-typography-font-family-sans)");
    expect(heading1).toContain("font-size: var(--zui-typography-font-size-3xl)");
    expect(heading1).toContain("line-height: var(--zui-typography-line-height-3xl)");
    expect(heading1).toContain("font-weight: var(--zui-typography-font-weight-bold)");
    expect(heading1).toContain("letter-spacing: var(--zui-typography-letter-spacing-tight)");
    const code = ruleOf(css, textStyle.code);
    expect(code).toContain("font-family: var(--zui-typography-font-family-mono)");
    expect(code).toContain("font-size: var(--zui-typography-font-size-sm)");
    for (const name of Object.values(textStyle)) {
      const block = ruleOf(css, name);
      expect(block).not.toMatch(/font-size:\s*\d+px/u);
      expect(block).toContain("var(--zui-typography-");
    }
  });
});
