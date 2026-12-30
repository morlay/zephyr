// 判据：主题真的产成 CSS —— `theme.css.ts` 的 `createGlobalTheme` 在 `body` 与 `body[data-ds-dark-theme]`
// 上写出两套 token 声明（只声明 `var()` 引用不够，值要真的进样式表）；运行期写入的变量不被主题规则遮蔽。
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { vars } from "../theme.css.ts";

/** 注入到 head 的主题样式文本（`theme.css.ts` 那一份：含 `--dsw-alias-bg-base` 声明的 style）。 */
function themeCssOf(): string {
  const injected = [...document.head.querySelectorAll("style[data-plugin-css]")]
    .map((tag) => tag.textContent ?? "")
    .filter((text) => text.includes("--dsw-alias-bg-base"));
  expect(injected.length, "主题样式没注入 head").toBeGreaterThan(0);
  return injected.join("\n");
}

/** 一块规则的声明文本（按选择器切出：断言只看那一块里的声明）。 */
function blockOf(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const matched = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "u").exec(css);
  expect(matched, `样式里没有 ${selector} 块`).not.toBeNull();
  return matched?.[1] ?? "";
}

describe("主题产出（theme.css.ts 的两套全局主题）", () => {
  test("浅色：body 上写出生成物的浅色默认值", () => {
    const css = themeCssOf();
    // 契约仍然对齐上游 cssvar（`vars` 从 theme.css.ts 转出，引入即产主题）。
    expect(vars.design.color.alias.bg.base).toBe("var(--dsw-alias-bg-base)");
    expect(css).toMatch(
      /body\s*\{[^}]*--dsw-alias-bg-base:\s*var\(--dsw-static-neutral-bluish-00\)/u,
    );
    expect(css).toMatch(/--dsw-radius-md:\s*calc\(9px \* var\(--dsw-corner-radius-scale\)\)/u);
  });

  test("深色：body[data-ds-dark-theme] 上写出同一批 token 的深色值", () => {
    const css = themeCssOf();
    expect(css).toMatch(
      /body\[data-ds-dark-theme\]\s*\{[^}]*--dsw-alias-bg-base:\s*var\(--dsw-static-neutral-bluish-950\)/u,
    );
    // 两套选择器都在（浅色 `body` 一块、深色 `body[data-ds-dark-theme]` 一块）。
    expect(blockOf(css, "body")).not.toBe("");
    expect(blockOf(css, "body[data-ds-dark-theme]")).not.toBe("");
  });

  test("DPR 线宽 `--dsh-hairline-width` 不由主题决定：两块都只写 `inherit`，不遮蔽 html inline 的 DPR 值", () => {
    const css = themeCssOf();
    // 上游 installThemeStyles 按 DPR 把线宽内联写在 `<html>`（documentElement）上（DPR=1 → 1px）；
    // body 上的静态 `0.5px` 会遮蔽继承，所以值树写 `inherit`（body 取祖先 html 的计算值）。
    expect(blockOf(css, "body")).toMatch(/--dsh-hairline-width:\s*inherit/u);
    expect(blockOf(css, "body[data-ds-dark-theme]")).toMatch(/--dsh-hairline-width:\s*inherit/u);
    // 主题样式里每一处线宽声明都必须是 inherit（不得写死成具体长度）。
    const declared = [...css.matchAll(/--dsh-hairline-width:\s*([^;}]+)/gu)].map((match) =>
      (match[1] ?? "").trim(),
    );
    expect(declared.length).toBeGreaterThan(0);
    expect(declared.every((value) => value === "inherit")).toBe(true);
    // 模拟上游脚本：html inline 写 1px。主题规则不决定该变量的值（`inherit`），html 的 inline 不被主题覆盖。
    document.documentElement.style.setProperty("--dsh-hairline-width", "1px");
    try {
      expect(document.documentElement.style.getPropertyValue("--dsh-hairline-width")).toBe("1px");
      // 规则形态是 `inherit` → body 的计算值取祖先（html）的值。happy-dom 不实现自定义属性的继承计算，
      // 所以这里以规则形态 + html inline 未被覆盖为证（真实浏览器里 `inherit` 取父元素计算值）。
    } finally {
      document.documentElement.style.removeProperty("--dsh-hairline-width");
    }
  });

  test("运行期字号 / 用户字体表：主题留上游默认，ThemePresenter 写在 body 的 inline style 优先于规则", () => {
    const css = themeCssOf();
    // 主题规则里有上游默认（没有 presenter 写 inline 时的值）。
    expect(blockOf(css, "body")).toMatch(/--dsh-content-font-size:\s*14px/u);
    expect(blockOf(css, "body")).toMatch(/--dsh-font-family-text:/u);
    // presenter 写 body inline → inline 优先于任何规则（happy-dom 能算出 inline 覆盖）。
    document.body.style.setProperty("--dsh-content-font-size", "18px");
    document.body.style.setProperty("--dsh-font-family-text", '"User Font"');
    try {
      const computed = getComputedStyle(document.body);
      expect(computed.getPropertyValue("--dsh-content-font-size")).toBe("18px");
      expect(computed.getPropertyValue("--dsh-font-family-text")).toContain("User Font");
    } finally {
      document.body.style.removeProperty("--dsh-content-font-size");
      document.body.style.removeProperty("--dsh-font-family-text");
    }
  });

  test("darwin 专属的 9 个变量在主题里是 `initial`（上游 darwin 块 specificity 更高，照旧覆盖）", () => {
    const css = themeCssOf();
    expect(blockOf(css, "body")).toMatch(/--dsw-specific-sidebar-glass-fill:\s*initial/u);
    expect(blockOf(css, "body")).toMatch(/--dsw-specific-sidebar-tint:\s*initial/u);
  });
});
