// 判据（真清单 + 真渲染 + 浏览器 history）：地址 ↔ 页面四页对得上。
//
// - / 停在 /（没有会话域，/ 不被规范化走），渲染概览 showcase（不是全部组件的状态矩阵）；
// - /components 深链渲染组件目录（卡片网格）；/components/<kebab> 深链渲染该组件的文档页（示例 + 上下页）；
// - /theming 深链渲染主题页（外观 / 字体 / token 覆盖层三节，原来是外壳里的 theming 浮层）；
// - 未知 name 保留地址、给未找到 + 回目录入口；未匹配地址 replace 到 /；
// - 概览场景的组件入口、目录卡片、顶栏 / 侧栏导航与后退都按地址走。
//
// 地址驱动用的是真清单里 provideRouter() 的默认浏览器 history（jsdom 的 window.history）：
// app 的依赖里没有 history 包，用例不另装内存实现——真装配跑的也是同一条链路。
import { fireEvent, screen, within } from "@testing-library/react";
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
 * 按给定初始地址装配真清单并挂载到 #root（用例结束自动收树与卸行）。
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
 * 取容器里必须存在的一个元素（缺了就让用例红）。
 * @param container - 挂载点。
 * @param selector - CSS 选择器。
 * @param label - 诊断文案。
 * @returns 元素。
 */
function mustHave(container: HTMLElement, selector: string, label: string): HTMLElement {
  const node = container.querySelector(selector);
  if (!(node instanceof HTMLElement)) throw new Error("缺 " + label + "（" + selector + "）");
  return node;
}

/**
 * 等某一页渲染出来。
 * @param container - 挂载点。
 * @param page - 页面身份（data-page）。
 */
async function waitForPage(
  container: HTMLElement,
  page: "home" | "catalog" | "detail" | "theming",
): Promise<void> {
  await vi.waitFor(
    () => {
      expect(
        container.querySelector('[data-role="gallery-page"][data-page="' + page + '"]'),
        "等 " + page + " 页渲染出来",
      ).toBeTruthy();
    },
    { timeout: 20_000, interval: 20 },
  );
}

/**
 * 等地址变成给定路径（前进 / 后退是异步的）。
 * @param pathname - 期望的 location.pathname。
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
  test("/：停在 /（无会话不被规范化），渲染概览 showcase 与文档站外壳", async () => {
    const { container, router, layout } = await mountGallery("/");
    expect(window.location.pathname).toBe("/");
    expect(router.match()?.route.path).toBe("");
    expect(layout.panelInfo.getSnapshot().activePanelId, "root 等价于无全局面板").toBeNull();
    await waitForPage(container, "home");
    expect(container.querySelectorAll('[data-role="gallery-showcase"]').length).toBe(4);
    expect(
      container.querySelectorAll('[data-role="gallery-demo"]').length,
      "概览只放场景，不放全部组件的状态矩阵",
    ).toBe(0);
    // 三栏壳：顶栏 + 左侧导航 + 本页目录（概览的各场景）。
    mustHave(container, '[data-role="gallery-topbar"]', "顶栏");
    mustHave(container, '[data-role="gallery-sidebar"]', "左侧导航");
    mustHave(container, '[data-role="gallery-toc"]', "本页目录");
    // 主题不在外壳里：它是 /theming 独立页。
    expect(container.querySelector('[data-role="gallery-theming"]')).toBeNull();
  }, 60_000);

  test("深链 /components：渲染组件目录（卡片网格），不画概览场景", async () => {
    const { container, router, layout } = await mountGallery("/components");
    expect(window.location.pathname).toBe("/components");
    expect(router.match()?.route.path).toBe("/components");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("gallery-components");
    await waitForPage(container, "catalog");
    // 两个大分类（组件 / 布局原语与页面容器）：分组就是 examples 住的那两个目录。
    expect(container.querySelectorAll('[data-role="gallery-catalog-group"]').length).toBe(2);
    const card = mustHave(
      container,
      '[data-role="gallery-catalog-entry"][data-component="Button"]',
      "Button 的目录卡片",
    );
    expect(card.getAttribute("href")).toBe("/components/button");
    expect(container.querySelector('[data-role="gallery-showcase"]')).toBeNull();
  }, 60_000);

  test("深链 /components/button：渲染 Button 的文档页（示例 + TOC + 上下页），侧栏高亮它", async () => {
    const { container, router, layout } = await mountGallery("/components/button");
    expect(window.location.pathname).toBe("/components/button");
    expect(router.match()?.route.path).toBe("/components/{name}");
    expect(router.match()?.params).toEqual({ name: "button" });
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("gallery-component");
    await waitForPage(container, "detail");
    expect(container.querySelector('[data-role="gallery-demo"][data-demo="Button"]')).toBeTruthy();
    expect(container.querySelector('[data-role="page-title"]')?.textContent).toBe("Button");
    expect(container.querySelector('[data-role="gallery-breadcrumb"]')?.textContent).toContain(
      "Button",
    );
    // 分节锚点与右侧 TOC 对得上。
    mustHave(container, "#example", "示例分节");
    mustHave(container, '[data-role="gallery-toc"] a[href="#example"]', "TOC 的示例锚");
    // 底部上下页（按字母序相邻）。
    expect(
      mustHave(container, '[data-role="gallery-pager-prev"]', "上一件").getAttribute(
        "data-component",
      ),
    ).toBe("Avatar");
    expect(
      mustHave(container, '[data-role="gallery-pager-next"]', "下一件").getAttribute(
        "data-component",
      ),
    ).toBe("Calendar");
    // 侧栏的当前项就是这一件。
    const sidebar = mustHave(container, '[data-role="gallery-sidebar"]', "左侧导航");
    const current = sidebar.querySelectorAll(
      '[data-role="gallery-sidenav-item"][aria-current="page"]',
    );
    expect(current.length).toBe(1);
    expect(current[0]?.getAttribute("data-component")).toBe("Button");
    expect(container.querySelector('[data-role="gallery-page"][data-page="catalog"]')).toBeNull();
  }, 60_000);

  test("深链 /theming：渲染主题页三节（外观 / 字体 / token 覆盖层）", async () => {
    const { container, router, layout } = await mountGallery("/theming");
    expect(window.location.pathname).toBe("/theming");
    expect(router.match()?.route.path).toBe("/theming");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("gallery-theming");
    await waitForPage(container, "theming");
    // 页面根是 gallery-theming（不是外壳里的浮层：它在 gallery-page 之内）。
    const page = mustHave(container, '[data-role="gallery-page"][data-page="theming"]', "主题页");
    expect(page.querySelector('[data-role="gallery-theming"]')).toBeTruthy();
    expect([...page.querySelectorAll("section[id]")].map((node) => node.id)).toEqual([
      "appearance",
      "typography",
      "tokens",
    ]);
    expect(
      mustHave(container, '[data-role="gallery-toc"] a[href="#tokens"]', "TOC 的 token 锚"),
    ).toBeTruthy();
    expect(container.querySelectorAll('[data-role="gallery-token-row"]').length).toBeGreaterThan(0);
    expect(container.querySelector('[data-role="gallery-showcase"]')).toBeNull();
  }, 60_000);

  test("概览场景的相关组件入口走 /components/<kebab>：点 Button 进详情页", async () => {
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

  test("目录卡片进详情：ToggleGroup → /components/toggle-group，渲染它的示例", async () => {
    const { container } = await mountGallery("/components");
    await waitForPage(container, "catalog");
    const card = mustHave(
      container,
      '[data-role="gallery-catalog-entry"][data-component="ToggleGroup"]',
      "ToggleGroup 的目录卡片",
    );
    fireEvent.click(card);
    expect(window.location.pathname).toBe("/components/toggle-group");
    await vi.waitFor(
      () => {
        expect(
          container.querySelector('[data-role="gallery-demo"][data-demo="ToggleGroup"]'),
          "等 ToggleGroup 的示例",
        ).toBeTruthy();
      },
      { timeout: 20_000, interval: 20 },
    );
  }, 60_000);

  test("未知 name /components/nope：地址保留、给未找到 + 回目录入口", async () => {
    const { container } = await mountGallery("/components/nope");
    expect(window.location.pathname, "宽松路由：地址保留，不静默改写").toBe("/components/nope");
    await waitForPage(container, "detail");
    expect(container.querySelector('[data-role="gallery-not-found"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "回到组件目录" }));
    expect(window.location.pathname).toBe("/components");
    await waitForPage(container, "catalog");
  }, 60_000);

  test("未匹配地址 /nope：replace 到 / 并渲染概览", async () => {
    const { container, router, layout } = await mountGallery("/nope");
    expect(window.location.pathname).toBe("/");
    expect(router.match()?.route.path).toBe("");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBeNull();
    await waitForPage(container, "home");
  }, 60_000);

  test("顶栏导航与后退：概览 → 组件 → 主题 → 概览，back() 回主题页", async () => {
    const { container } = await mountGallery("/");
    await waitForPage(container, "home");
    // 切页时 `main` 换座位、整棵外壳重挂（新的 topbar DOM）：每次点完都重新取一次。
    const topLink = (name: string): HTMLElement =>
      within(mustHave(container, '[data-role="gallery-topbar"]', "顶栏")).getByRole("link", {
        name,
      });
    fireEvent.click(topLink("组件"));
    expect(window.location.pathname).toBe("/components");
    await waitForPage(container, "catalog");
    fireEvent.click(topLink("主题"));
    expect(window.location.pathname).toBe("/theming");
    await waitForPage(container, "theming");
    fireEvent.click(topLink("概览"));
    expect(window.location.pathname).toBe("/");
    await waitForPage(container, "home");
    window.history.back();
    await waitForPath("/theming");
    await waitForPage(container, "theming");
  }, 60_000);

  test("侧栏组件条目走地址：点 Select 进 /components/select", async () => {
    const { container } = await mountGallery("/");
    await waitForPage(container, "home");
    const item = mustHave(
      container,
      '[data-role="gallery-sidenav-item"][data-component="Select"]',
      "侧栏的 Select 条目",
    );
    fireEvent.click(item);
    expect(window.location.pathname).toBe("/components/select");
    await vi.waitFor(
      () => {
        expect(
          container.querySelector('[data-role="gallery-demo"][data-demo="Select"]'),
          "等 Select 的示例",
        ).toBeTruthy();
      },
      { timeout: 20_000, interval: 20 },
    );
  }, 60_000);
  test("深链 /components/choice-group：带 hooks 的示例渲染正常；侧栏切到 Avatar 再切回来不抛错", async () => {
    const { container } = await mountGallery("/components/choice-group");
    await waitForPage(container, "detail");
    const demo = mustHave(
      container,
      '[data-role="gallery-demo"][data-demo="ChoiceGroup"]',
      "ChoiceGroup 的示例卡",
    );
    expect(demo.textContent).toContain("单选 / 选中 + 推荐徽标");
    // 侧栏切到无 hooks 的示例（Avatar）再切回带 hooks 的示例：gallery-component 这一个座位不重挂、只重渲染，
    // 示例被当普通函数调用时 hooks 数量一变就抛「Rendered more hooks than during the previous render」。
    fireEvent.click(
      mustHave(
        container,
        '[data-role="gallery-sidenav-item"][data-component="Avatar"]',
        "侧栏的 Avatar 条目",
      ),
    );
    await vi.waitFor(
      () => {
        expect(
          container.querySelector('[data-role="gallery-demo"][data-demo="Avatar"]'),
          "等 Avatar 的示例",
        ).toBeTruthy();
      },
      { timeout: 20_000, interval: 20 },
    );
    expect(window.location.pathname).toBe("/components/avatar");
    fireEvent.click(
      mustHave(
        container,
        '[data-role="gallery-sidenav-item"][data-component="ChoiceGroup"]',
        "侧栏的 ChoiceGroup 条目",
      ),
    );
    await vi.waitFor(
      () => {
        expect(
          container.querySelector('[data-role="gallery-demo"][data-demo="ChoiceGroup"]'),
          "等切回来的 ChoiceGroup 示例",
        ).toBeTruthy();
      },
      { timeout: 20_000, interval: 20 },
    );
    expect(window.location.pathname).toBe("/components/choice-group");
    expect(container.querySelector('[data-role="page-title"]')?.textContent).toBe("ChoiceGroup");
  }, 60_000);
});
