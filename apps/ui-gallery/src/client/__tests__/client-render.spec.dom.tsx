// 判据：画廊清单装配后**真渲染 root** 能出首页 showcase，不抛 `SlotAssemblyError`（`session-maybe` 缺 adapter）。
//
// 为什么必须有这条：`client-boot.spec.dom.ts` 只判「装得起来 / 能卸载」，没有真渲染 root——
// 上游 `renderRoot` 无条件包 `<ScopeProvider scope="session-maybe">`，缺 `session` adapter 时
// 浏览器里才炸（`SlotAssemblyError: scope 'session-maybe' rendered without an installed adapter`），
// 装配测试全绿也拦不住。这里照着 `zephyr-ui/src/ui/__tests__/render.smoke.spec.dom.ts` 的路径：
// 装配 → `UiRendererClient.mount(#root)` → 等 `[data-role="gallery-page"]` 出现。
//
// 首页断言的重点：**渲染的是场景 showcase**（4 个 `gallery-showcase`），不是全部组件的状态矩阵
// （`gallery-demo` 为 0）——单件的状态矩阵在 `/components/<kebab>` 的详情页（见 `gallery-routes`）。
// 外壳是文档站三栏（顶栏 / 左侧导航 / 主内容 / 右侧本页目录）；主题是 `/theming` 独立页。
//
// 本 app **不装任何 `session` scope 行**（不装会话域，也不装测试夹具行）：能过靠的是机制层的 host 读口
// 兜底（`SlotRendererInstaller` 的包装渲染器，见 `zephyr-ui/src/ui/slots.provide.ts`）。
import { vi } from "vitest";
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { SlotsClient as Slots, UiRendererClient } from "@morlay/zephyr-ui/contract";
import { galleryClientProviders } from "../client.provide.ts";

/**
 * 装一份清单并挂载到 `#root`，跑完 `onInit` 后返回卸载面。
 * @param providers - 要装的清单。
 * @returns app、已挂载的容器与卸载函数。
 */
async function mountGallery(
  providers: Parameters<typeof bootstrapApplication>[0]["providers"],
): Promise<{
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly container: HTMLElement;
  readonly unmount: () => void;
}> {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById("root");
  if (container === null) throw new Error("缺 #root 挂载点");
  window.history.replaceState(null, "", "/");
  const app = await bootstrapApplication({ providers, timeoutMs: 60_000 });
  const unmount = app.get(UiRendererClient).mount(container);
  return { app, container, unmount };
}

describe("画廊清单真渲染（session-maybe scope 兜底）", () => {
  test("装配后渲染 root 出首页 showcase：不抛 SlotAssemblyError", async () => {
    const { app, container, unmount } = await mountGallery(galleryClientProviders());
    try {
      // root 位置有登记（布局行的壳）：渲染的前提，不是断言的主体。
      expect(app.get(Slots).entries("root").length).toBeGreaterThan(0);
      // React 的 createRoot 异步提交：**等条件**而不是等时间。
      await vi.waitFor(
        () => {
          expect(
            container.querySelector('[data-role="gallery-page"][data-page="home"]'),
          ).toBeTruthy();
        },
        { timeout: 20_000, interval: 20 },
      );
      // 首页是场景 showcase（4 个），不是全部组件的状态矩阵。
      expect(container.querySelectorAll('[data-role="gallery-showcase"]').length).toBe(4);
      expect(container.querySelectorAll('[data-role="gallery-demo"]').length).toBe(0);
      // 文档站三栏：顶栏（站名 + 一级导航）、左侧导航与本页目录都在。
      expect(container.querySelector('[data-role="gallery-topbar"]')).toBeTruthy();
      expect(container.querySelector('[data-role="gallery-topnav"]')).toBeTruthy();
      expect(container.querySelector('[data-role="gallery-sidebar"]')).toBeTruthy();
      expect(container.querySelector('[data-role="gallery-toc"]')).toBeTruthy();
      // theming 不在外壳里（它是 `/theming` 独立页）。
      expect(container.querySelector('[data-role="gallery-theming"]')).toBeNull();
      // 真清单渲染后主题样式已注入 head（`--zui-*` 浅 / 深两套）：组件样式的 `var(--zui-*)` 才有值。
      const themeCss = [...document.head.querySelectorAll("style[data-plugin-css]")]
        .filter((tag) => (tag.getAttribute("data-plugin-css") ?? "").endsWith("theme/theme.css.ts"))
        .map((tag) => tag.textContent ?? "")
        .join("\n");
      expect(themeCss, "画廊清单渲染后主题样式没注入 head").toContain(
        "--zui-color-semantic-background-base",
      );
      expect(themeCss).toMatch(/--zui-color-scale-gray-1:\s*(?:#fff|#ffffff);/u);
      expect(themeCss).toContain("body[data-ds-dark-theme]");
    } finally {
      // 先收 React 树再卸行（行先卸会把 root entry 撤掉，仍挂着的树重渲染会抛）。
      unmount();
      await app.dispose();
    }
  }, 60_000);
});
