// 判据：主题真的产成 CSS —— `theme.css.ts` 的 `createGlobalTheme` 在 `body` 与 `body[data-ds-dark-theme]` 上写出
// our design system 的浅 / 深两套值；两套**只有色阶不同**（语义值引用色阶，深色作用域内自动跟随）；
// 不做上游复写（没有 `--dsw-*` / `--ui-*` 别名）。
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { vars } from "../theme.css.ts";

/** 注入到 head 的主题样式文本（`theme.css.ts` 那一份：按 style 标签的 `data-plugin-css` 身份选，不靠文本猜）。 */
function themeCssOf(): string {
  const injected = [...document.head.querySelectorAll("style[data-plugin-css]")]
    // tag 身份 = 包名 / 源内相对路径（组件样式表也引用 `--zui-*` 变量，按文本筛会误收别的表）。
    .filter((tag) => (tag.getAttribute("data-plugin-css") ?? "").endsWith("theme/theme.css.ts"))
    .map((tag) => tag.textContent ?? "");
  expect(injected.length, "主题样式没注入 head").toBeGreaterThan(0);
  return injected.join("\n");
}

/** 某个选择器的全部规则块里的声明文本。 */
function declarationsOf(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const blocks = [...css.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "gu"))].map(
    (matched) => matched[1] ?? "",
  );
  expect(blocks.length, `样式里没有 ${selector} 块`).toBeGreaterThan(0);
  return blocks.join("\n");
}

/** 一块声明文本 → `变量名 → 值`（去掉 `--zui-color-scale-*`）。 */
function nonScaleDeclarationsOf(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const matched of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gu)) {
    const name = matched[1] ?? "";
    if (name.startsWith("--zui-color-scale-")) continue;
    out[name] = (matched[2] ?? "").trim();
  }
  return out;
}

describe("主题产出（theme.css.ts：our theming 的浅 / 深两套全局主题）", () => {
  test("浅色：body 上写出色阶的浅色值与同一份语义 / 尺度值", () => {
    const css = themeCssOf();
    expect(vars.color.semantic.background.base).toBe("var(--zui-color-semantic-background-base)");
    const body = declarationsOf(css, "body");
    // 色阶：浅色的 gray.1 是白色（生产样式被 minify 成 `#fff`）。
    expect(body).toMatch(/--zui-color-scale-gray-1:\s*(?:#fff|#ffffff);/u);
    expect(body).toMatch(/--zui-color-scale-gray-12:\s*#0f1115;/u);
    // 语义颜色引用色阶（同一份值）。
    expect(body).toMatch(
      /--zui-color-semantic-background-base:\s*var\(--zui-color-scale-gray-1\)/u,
    );
    expect(body).toMatch(/--zui-color-semantic-border-focus:\s*var\(--zui-color-scale-accent-8\)/u);
    // 尺度域（单值）：间距 / 层叠 / 字号 / 字重 / 焦点环 / 透明度。
    expect(body).toMatch(/--zui-space-2:\s*8px/u);
    expect(body).toMatch(/--zui-z-index-modal:\s*1300/u);
    expect(body).toMatch(/--zui-typography-font-size-lg:\s*14px/u);
    expect(body).toMatch(/--zui-typography-font-weight-bold:\s*700/u);
    expect(body).toMatch(/--zui-focus-ring-color:\s*var\(--zui-color-semantic-border-focus\)/u);
    expect(body).toMatch(/--zui-opacity-disabled:\s*(?:0\.4|\.4);/u);
  });

  test("深色：body[data-ds-dark-theme] 上写出色阶的深色值；两套只有色阶不同", () => {
    const css = themeCssOf();
    const dark = declarationsOf(css, "body[data-ds-dark-theme]");
    expect(dark).toMatch(/--zui-color-scale-gray-1:\s*#151517/u);
    expect(dark).toMatch(/--zui-color-scale-gray-12:\s*#f9fafb/u);
    // 语义值是同一份（引用色阶）——深色下自动解析成深色色阶。
    expect(dark).toMatch(
      /--zui-color-semantic-background-base:\s*var\(--zui-color-scale-gray-1\)/u,
    );
    // 色阶之外，两块声明完全相同（语义 / 尺度域单值）。
    const light = declarationsOf(css, "body");
    expect(nonScaleDeclarationsOf(dark)).toEqual(nonScaleDeclarationsOf(light));
    // 浅色那块不写深色色阶。
    expect(light).not.toMatch(/--zui-color-scale-gray-1:\s*#151517/u);
  });

  test("不做上游复写：注入的主题样式里只有 our 变量（--zui-*），没有 --dsw-* / --dsh-* / --ds-* / --ui-*", () => {
    const css = themeCssOf();
    expect(css).not.toContain("--dsw-");
    expect(css).not.toContain("--dsh-");
    expect(css).not.toContain("--ds-");
    expect(css).not.toMatch(/--ui-(?!con)/u);
    const declared = [...css.matchAll(/(--[a-z0-9-]+)\s*:/gu)].map((matched) => matched[1] ?? "");
    expect(declared.length).toBeGreaterThanOrEqual(300);
    expect(declared.filter((name) => !name.startsWith("--zui-"))).toEqual([]);
  });

  test("覆盖层（body inline style）写 our 变量名即生效：inline 优先于主题规则", () => {
    // theming 面板的覆盖层走 `ThemeClient.overrideTokens(source, { "--zui-…": { light, dark } })` → presenter 写 body
    // inline style。这里验证机制：body inline 的 `--zui-*` 读出来就是覆盖值（inline 优先于 `createGlobalTheme` 的规则）。
    const name = "--zui-color-semantic-background-base";
    document.body.style.setProperty(name, "rgb(1, 2, 3)");
    try {
      expect(document.body.style.getPropertyValue(name)).toBe("rgb(1, 2, 3)");
      expect(getComputedStyle(document.body).getPropertyValue(name)).toBe("rgb(1, 2, 3)");
    } finally {
      document.body.style.removeProperty(name);
    }
  });
});
