// 判据：**真机浏览器半清单入口求值时带上 our design system 的主题样式** —— `appClientProviders()`
//（`just custom dev` / `just custom build` 装的就是这份清单）之后 `document.head` 里有 `theme/theme.css.ts`
// 注入的 `<style>`（`--zui-*` 浅 / 深两套都在）。
//
// 为什么必须有这条：`zephyr-custom` 的清单只从 `@morlay/zephyr-ui/ui` 取 `provideRouter` 与 `SidebarRightDefault`，
// 装配链（`provideClientChain()` → `provideUi()`）也不引主题 —— 之前 `theme.css.ts` 从未被求值，页面里
// `--zui-*` 全部未定义、组件 `.css.ts` 的 `var(--zui-*)` 取不到值（"zui 的 theme 需要有地方注册一次"）。
// `client-boot.spec.dom.ts` 只判「装得起来」，装配全绿也拦不住这个（样式缺失不抛错）。
//
// 为什么必须独立进程（`.dom.isolate.ts`）：`ui` project 是 `isolate: false`（同 worker 共用模块图），
// 同 worker 里别的 app（ui-gallery）的用例会引 `@morlay/zephyr-ui/theme` → `theme.css.ts` 已求值 → 假绿。
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** `theme.css.ts` 注入到 head 的那张 `<style>` 的文本（按 `data-plugin-css` 身份选，不按文本猜）。 */
function themeCssTags(): Element[] {
  return [...document.head.querySelectorAll("style[data-plugin-css]")].filter((tag) =>
    (tag.getAttribute("data-plugin-css") ?? "").endsWith("theme/theme.css.ts"),
  );
}

describe("zephyr-custom 的 client 清单带上主题样式（注册一次在 UI 面出口）", () => {
  test("取清单（appClientProviders）后 head 里有 theme 样式：--zui-* 浅 / 深两套都在", async () => {
    // 前置：干净进程里断言前不该已有 theme 样式（否则下面的绿不算数）。静态 import 会在收集阶段就求值，
    // 所以清单入口要在断言之后动态 import。
    expect(themeCssTags().length, "干净模块图里不该已有 theme 样式").toBe(0);
    // 取清单：与 `app-boot.ts` 调 `bootstrapClient({ providers: appClientProviders() })` 同一个模块图入口。
    const { appClientProviders } = await import("../client.provide.ts");
    expect(appClientProviders().length).toBeGreaterThan(50);
    const tags = themeCssTags();
    expect(tags.length, "custom 的 client 清单入口没带上主题样式（注册点丢了？）").toBe(1);
    const css = tags.map((tag) => tag.textContent ?? "").join("\n");
    expect(css).toMatch(/--zui-color-scale-gray-1:\s*(?:#fff|#ffffff);/u);
    expect(css).toContain("body[data-ds-dark-theme]");
    expect(css).toMatch(/--zui-color-semantic-background-base:\s*var\(--zui-color-scale-gray-1\)/u);
    // computed style 里也真的读得到（happy-dom 把主题规则算进去、var 链解开）。
    const computed = getComputedStyle(document.body).getPropertyValue(
      "--zui-color-semantic-background-base",
    );
    expect(computed, "computed style 里读不到 --zui-*：主题样式没生效").toMatch(
      /^#(?:fff|ffffff)$/u,
    );
  }, 60_000);
});
