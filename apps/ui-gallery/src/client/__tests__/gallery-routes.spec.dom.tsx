// 判据（真清单 + 真渲染 + 浏览器 history）：地址 ↔ 页面三页对得上。
//
// - `/` 停在 `/`（没有会话域，`/` 不被规范化走），渲染首页 showcase（不是全部组件的状态矩阵）；
// - `/components` 深链渲染组件目录；`/components/<kebab>` 深链渲染该组件的状态矩阵；
// - 未知 name 保留地址、给未找到 + 回目录入口；未匹配地址 `replace` 到 `/`；
// - 首页场景的组件入口、目录入口、外壳导航与后退都按地址走。
//
// 地址驱动用的是真清单里 `provideRouter()` 的默认浏览器 history（jsdom 的 `window.history`）：
// app 的依赖里没有 `history` 包，用例不另装内存实现——真装配跑的也是同一条链路。
import { fireEvent, screen } from "@testing-library/react";
import { onTestFinished, vi } from "vitest";
import { bootstrapApplication, type App } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { LayoutClient, Router, UiRendererClient } from "@morlay/zephyr-ui/contract";
import { galleryClientProviders } from "../client.provide.ts";

/** 一次装配与挂载的结果。 */
interface Mounted {
  readonly app: App;
  readonly container: HTMLElement;
  readonly router: Router;
  readonly layout: LayoutClient;
}

/**
 * 按给定初始地址装配真清单并挂载到 `#root`（用例结束自动收树与卸行）。
 * @param initial - 初始地址（模拟深链 / 刷新）。
 * @returns 装配、容器与两样对外面。
 */
async function mountGallery(initial: string): Promise<Mounted> {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById("root");
  if (container === null) throw new Error("缺 #root 挂载点");
  window.history.replaceState(null, "", initial);
  const app = await bootstrapApplication({
    providers: galleryClientProviders(),
    timeoutMs: 60_000,
  });
  const unmount = app.get(UiRendererClient).mount(container);
  onTestFinished(async () => {
    // 先收 React 树再卸行（行先卸会把 root entry 撤掉，仍挂着的树重渲染会抛）。
    unmount();
    await app.dispose();
  });
  return { app, container, router: app.get(Router), layout: app.get(LayoutClient) };
}

/**
 * 等某一页渲染出来。
 * @param container - 挂载点。
 * @param page - 页面身份（`data-page`）。
 */
async function waitForPage(
  container: HTMLElement,
  page: "home" | "catalog" | "detail",
): Promise<void> {
  await vi.waitFor(
    () => {
      expect(
        container.querySelector(`[data-role="gallery-page"][data-page="${page}"]`),
        `等 ${page} 页渲染出来`,
      ).toBeTruthy();
    },
    { timeout: 20_000, interval: 20 },
  );
}

/**
 * 等地址变成给定路径（前进 / 后退是异步的）。
 * @param pathname - 期望的 `location.pathname`。
 */
async function waitForPath(pathname: string): Promise<void> {
  await vi.waitFor(
    () => {
      expect(window.location.pathname).toBe(pathname);
    },
    { timeout: 20_000, interval: 20 },
  );
}

describe("gallery 路由（真清单 + 真渲染）", () => {
  test("`/`：停在 `/`（无会话不被规范化），渲染首页 showcase", async () => {
    const { container, router, layout } = await mountGallery("/");
    expect(window.location.pathname).toBe("/");
    expect(router.match()?.route.path).toBe("");
    expect(layout.panelInfo.getSnapshot().activePanelId, "root 等价于无全局面板").toBeNull();
    await waitForPage(container, "home");
    expect(container.querySelectorAll('[data-role="gallery-showcase"]').length).toBe(4);
    expect(
      container.querySelectorAll('[data-role="gallery-demo"]').length,
      "首页只放场景，不放全部组件的状态矩阵",
    ).toBe(0);
    expect(container.querySelector('[data-role="gallery-theming"]')).toBeTruthy();
  }, 60_000);

  test("深链 `/components`：渲染组件目录，不画首页场景", async () => {
    const { container, router, layout } = await mountGallery("/components");
    expect(window.location.pathname).toBe("/components");
    expect(router.match()?.route.path).toBe("/components");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("gallery-components");
    await waitForPage(container, "catalog");
    // 两个大分类（组件 / 布局原语与页面容器）：分组就是 examples 住的那两个目录。
    expect(container.querySelectorAll('[data-role="gallery-catalog-group"]').length).toBe(2);
    expect(
      container.querySelector('[data-role="gallery-catalog-entry"][data-component="Button"]'),
    ).toBeTruthy();
    expect(container.querySelector('[data-role="gallery-showcase"]')).toBeNull();
  }, 60_000);

  test("深链 `/components/button`：渲染 Button 的状态矩阵", async () => {
    const { container, router, layout } = await mountGallery("/components/button");
    expect(window.location.pathname).toBe("/components/button");
    expect(router.match()?.route.path).toBe("/components/{name}");
    expect(router.match()?.params).toEqual({ name: "button" });
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("gallery-component");
    await waitForPage(container, "detail");
    expect(container.querySelector('[data-role="gallery-demo"][data-demo="Button"]')).toBeTruthy();
    expect(container.querySelector('[data-role="gallery-page"][data-page="catalog"]')).toBeNull();
  }, 60_000);

  test("首页场景的相关组件入口走 `/components/<kebab>`：点 Button 进详情页", async () => {
    const { container } = await mountGallery("/");
    await waitForPage(container, "home");
    const link = container.querySelector(
      '[data-role="gallery-showcase-link"][data-component="Button"] button',
    );
    if (!(link instanceof HTMLElement)) throw new Error("缺 Button 的场景入口");
    fireEvent.click(link);
    expect(window.location.pathname).toBe("/components/button");
    await waitForPage(container, "detail");
    expect(container.querySelector('[data-role="gallery-demo"][data-demo="Button"]')).toBeTruthy();
    expect(container.querySelector('[data-role="gallery-page"][data-page="home"]')).toBeNull();
  }, 60_000);

  test("目录入口进详情：`ToggleGroup` → `/components/toggle-group`，渲染它的状态矩阵", async () => {
    const { container } = await mountGallery("/components");
    await waitForPage(container, "catalog");
    const entry = container.querySelector(
      '[data-role="gallery-catalog-entry"][data-component="ToggleGroup"] button',
    );
    if (!(entry instanceof HTMLElement)) throw new Error("缺 ToggleGroup 的目录入口");
    fireEvent.click(entry);
    expect(window.location.pathname).toBe("/components/toggle-group");
    await vi.waitFor(
      () => {
        expect(
          container.querySelector('[data-role="gallery-demo"][data-demo="ToggleGroup"]'),
          "等 ToggleGroup 的状态矩阵",
        ).toBeTruthy();
      },
      { timeout: 20_000, interval: 20 },
    );
  }, 60_000);

  test("未知 name `/components/nope`：地址保留、给未找到 + 回目录入口", async () => {
    const { container } = await mountGallery("/components/nope");
    expect(window.location.pathname, "宽松路由：地址保留，不静默改写").toBe("/components/nope");
    await waitForPage(container, "detail");
    expect(container.querySelector('[data-role="gallery-not-found"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "回到组件目录" }));
    expect(window.location.pathname).toBe("/components");
    await waitForPage(container, "catalog");
  }, 60_000);

  test("未匹配地址 `/nope`：`replace` 到 `/` 并渲染首页", async () => {
    const { container, router, layout } = await mountGallery("/nope");
    expect(window.location.pathname).toBe("/");
    expect(router.match()?.route.path).toBe("");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBeNull();
    await waitForPage(container, "home");
  }, 60_000);

  test("外壳导航与后退：首页 → 组件目录 → 首页，`back()` 回组件目录", async () => {
    const { container } = await mountGallery("/");
    await waitForPage(container, "home");
    fireEvent.click(screen.getByRole("button", { name: "组件目录" }));
    expect(window.location.pathname).toBe("/components");
    await waitForPage(container, "catalog");
    fireEvent.click(screen.getByRole("button", { name: "首页" }));
    expect(window.location.pathname).toBe("/");
    await waitForPage(container, "home");
    window.history.back();
    await waitForPath("/components");
    await waitForPage(container, "catalog");
  }, 60_000);
});
