// 判据：**UI 装配面出口求值时注册 our design system 的主题样式一次** —— `import "@morlay/zephyr-ui/ui"`
// 之后 `document.head` 里有 `theme/theme.css.ts` 注入的 `<style>`（`--zui-*` 浅 / 深两套都在）。
//
// 为什么必须是独立进程（`.dom.isolate.ts`）：vitest 的 `ui` project 是 `isolate: false`（同 worker 共用模块图），
// 别的用例（theme-css / gallery）可能已经求值过 `theme.css.ts` → 本用例会假绿。干净模块图才对得上「装配面自己
// 有没有引主题」这个判据。
//
// 咬的缺陷：`zephyr-custom`（`just custom dev`）的 client 清单只从 `@morlay/zephyr-ui/ui` 取装配函数与右栏行，
// 没有一处引 `@morlay/zephyr-ui/theme` → `theme.css.ts` 从未被求值 → 页面 `--zui-*` 全部未定义、样式不完整。
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** `theme.css.ts` 注入到 head 的那张 `<style>` 的文本（按 `data-plugin-css` 身份选，不按文本猜）。 */
function themeCssTags(): Element[] {
  return [...document.head.querySelectorAll("style[data-plugin-css]")].filter((tag) =>
    (tag.getAttribute("data-plugin-css") ?? "").endsWith("theme/theme.css.ts"),
  );
}

describe("UI 装配面出口注册主题样式一次", () => {
  test("import @morlay/zephyr-ui/ui 后 head 里有 theme 样式：--zui-* 浅 / 深两套都在", async () => {
    // 前置：干净进程里断言前不该已有 theme 样式（否则下面的绿不算数）。
    expect(themeCssTags().length, "干净模块图里不该已有 theme 样式").toBe(0);
    await import("@morlay/zephyr-ui/ui");
    const tags = themeCssTags();
    expect(tags.length, "UI 装配面出口求值后主题样式没注入 head（注册点丢了？）").toBe(1);
    const css = tags.map((tag) => tag.textContent ?? "").join("\n");
    // 浅 / 深两套：色阶浅色值（gray.1 = 白）与深色作用域、语义 token 都在。
    expect(css).toMatch(/--zui-color-scale-gray-1:\s*(?:#fff|#ffffff);/u);
    expect(css).toContain("body[data-ds-dark-theme]");
    expect(css).toMatch(/--zui-color-semantic-background-base:\s*var\(--zui-color-scale-gray-1\)/u);
    // 不只是样式文本在 head：computed style 里也真的读得到（happy-dom 把主题规则算进去、var 链解开）。
    const computed = getComputedStyle(document.body).getPropertyValue(
      "--zui-color-semantic-background-base",
    );
    expect(computed, "computed style 里读不到 --zui-*：主题样式没生效").toMatch(
      /^#(?:fff|ffffff)$/u,
    );
  }, 60_000);
});
